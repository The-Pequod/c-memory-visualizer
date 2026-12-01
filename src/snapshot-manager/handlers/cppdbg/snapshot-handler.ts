import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import type { MemorySnapshot, VariableSnapshot } from "../../snapshot-interfaces";
import { readDataSectionBounds, readStackBounds } from "../memory-bounds";
import { clearHeapValueSnapshots, collectHeapBlockSnapshots } from "../heap-snapshot";
import { collectRdataTargetPreviews } from "../memory-read";

export class GdbSnapshotHandler
{
    constructor(private readonly session: DebugSession, private readonly helperExePath: string)
    {
    }

    async collectMemorySnapshot(stoppedThreadId: number, signal: AbortSignal): Promise<MemorySnapshot | undefined>
    {
        const memorySnapshot: MemorySnapshot = {
            frames: [],
            globals: [],
            statics: [],
            heapBlockSnapshots: []
        };

        signal.throwIfAborted();
        const stackTraceArgs: DebugProtocol.StackTraceArguments = {
            threadId: stoppedThreadId,
            startFrame: 0,
            format: { parameters: false }
        };
        const stackTraceBody: DebugProtocol.StackTraceResponse["body"] =
            await this.session.customRequest("stackTrace", stackTraceArgs);

        const stackFrames = stackTraceBody.stackFrames;
        if (!stackFrames.length) {
            return;
        }

        const topFrameId = stackFrames[0].id;
        const dataSectionBounds = await readDataSectionBounds(this.session, topFrameId, signal);
        const { rdataLow, rdataHigh } = dataSectionBounds;
        const stackBounds = await readStackBounds(this.session, this.helperExePath, stoppedThreadId, topFrameId, signal);

        await clearHeapValueSnapshots(this.session, topFrameId, signal);

        signal.throwIfAborted();
        const globalAndStaticArgs: DebugProtocol.EvaluateArguments = {
            expression: "-exec python import json; print(json.dumps(global_static_snapshot.collect_global_and_static_variables()))",
            frameId: topFrameId
        };
        const globalAndStaticResponse: DebugProtocol.EvaluateResponse["body"] =
            await this.session.customRequest("evaluate", globalAndStaticArgs);

        signal.throwIfAborted();
        const { globals, statics } = JSON.parse(globalAndStaticResponse.result) as {
            globals: VariableSnapshot[];
            statics: VariableSnapshot[];
        };
        const globalAndStaticVariables = [...globals, ...statics];

        for (const variableSnapshot of globalAndStaticVariables) {
            const address = BigInt(variableSnapshot.address);
            if (
                (dataSectionBounds.dataLow <= address && address < dataSectionBounds.dataHigh) ||
                (dataSectionBounds.bssLow <= address && address < dataSectionBounds.bssHigh)
            ) {
                variableSnapshot.memoryRegion = "data";
            }
            else if (rdataLow <= address && address < rdataHigh) {
                variableSnapshot.memoryRegion = "rdata";
            }
            else {
                variableSnapshot.memoryRegion = "unknown";
            }
            await collectRdataTargetPreviews(variableSnapshot, rdataLow, rdataHigh, globalAndStaticVariables, this.session, signal);
        }
        memorySnapshot.globals = globals;
        memorySnapshot.statics = statics;

        for (const [frameIndex, frame] of stackFrames.entries()) {
            if (frame.source?.origin === "disassembly" || frame.source?.presentationHint === "deemphasize") {
                continue;
            }

            signal.throwIfAborted();
            const variableArgs: DebugProtocol.EvaluateArguments = {
                expression: "-exec python import json; print(json.dumps(variable_snapshot.collect_frame_variables(gdb.newest_frame()" +
                    `${".older()".repeat(frameIndex)})))`,
                frameId: frame.id
            };
            const variableResponse: DebugProtocol.EvaluateResponse["body"] =
                await this.session.customRequest("evaluate", variableArgs);

            signal.throwIfAborted();
            const frameVariableSnapshots = JSON.parse(variableResponse.result) as VariableSnapshot[];

            for (const variableSnapshot of frameVariableSnapshots) {
                const address = BigInt(variableSnapshot.address);
                variableSnapshot.memoryRegion = stackBounds.stackLow <= address && address < stackBounds.stackHigh
                    ? "stack"
                    : "unknown";
                await collectRdataTargetPreviews(variableSnapshot, rdataLow, rdataHigh, globalAndStaticVariables, this.session, signal);
            }
            memorySnapshot.frames.push({ frameId: frame.id, name: frame.name, variables: frameVariableSnapshots });
        }

        memorySnapshot.heapBlockSnapshots = await collectHeapBlockSnapshots(this.session, topFrameId, signal);
        for (const block of memorySnapshot.heapBlockSnapshots) {
            for (const variable of block.valueSnapshots ?? []) {
                await collectRdataTargetPreviews(variable, rdataLow, rdataHigh, globalAndStaticVariables, this.session, signal);
            }
        }

        signal.throwIfAborted();
        return memorySnapshot;
    }
}