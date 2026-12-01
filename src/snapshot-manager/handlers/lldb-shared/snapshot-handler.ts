import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import type { MemorySnapshot, VariableSnapshot } from "../../snapshot-interfaces";
import { readDataSectionBounds, readStackBounds } from "../memory-bounds";
import { clearHeapValueSnapshots, collectHeapBlockSnapshots } from "../heap-snapshot";
import { collectRdataTargetPreviews } from "../memory-read";

export class LldbSnapshotHandler
{
    constructor(private readonly session: DebugSession, private readonly helperExePath: string)
    {
    }

    async collectMemorySnapshot(stoppedThreadId: number, signal: AbortSignal): Promise<MemorySnapshot | undefined>
    {
        // Build the snapshot that will be sent to the webview.
        const memorySnapshot: MemorySnapshot = {
            frames: [],
            globals: [],
            statics: [],
            heapBlockSnapshots: []
        };

        signal.throwIfAborted();
        // Request the stack frames for the stopped thread.
        const stackTraceArgs: DebugProtocol.StackTraceArguments = {
            threadId: stoppedThreadId,
            startFrame: 0
        };
        const stackTraceBody: DebugProtocol.StackTraceResponse["body"] =
            await this.session.customRequest("stackTrace", stackTraceArgs);

        const stackFrames = stackTraceBody.stackFrames;
        if (!stackFrames.length) {
            return;
        }

        const topFrameId = stackFrames[0].id;  // Frame ID used in CodeLLDB's evaluate requests.
        const isCodeLldb = this.session.type === "lldb";
        const dataSectionBounds = await readDataSectionBounds(this.session, topFrameId, signal);
        const { rdataLow, rdataHigh } = dataSectionBounds;
        const stackBounds = await readStackBounds(this.session, this.helperExePath, stoppedThreadId, topFrameId, signal);

        // Clear the previous stop's heap value snapshots so referenced blocks are read again.
        await clearHeapValueSnapshots(this.session, topFrameId, signal);

        signal.throwIfAborted();
        // Request the global and static variable snapshots.
        const globalAndStaticArgs: DebugProtocol.EvaluateArguments = isCodeLldb
            ? {
                expression: "/py __import__('json').dumps(global_static_snapshot.collect_global_and_static_variables())",
                frameId: topFrameId
            }
            : {
                expression: "`eval-python global_static_snapshot.collect_global_and_static_variables()"
            };
        const globalAndStaticResponse: DebugProtocol.EvaluateResponse["body"] =
            await this.session.customRequest("evaluate", globalAndStaticArgs);

        const globalAndStaticJson = isCodeLldb
            ? JSON.parse(globalAndStaticResponse.result) as string
            : globalAndStaticResponse.result;
        const { globals, statics } = JSON.parse(globalAndStaticJson) as {
            globals: VariableSnapshot[];
            statics: VariableSnapshot[];
        };
        const globalAndStaticVariables = [...globals, ...statics];
        
        // Determine each variable's memory region from its address.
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
            // Preview bytes when a char pointer points into .rdata outside the collected variables.
            await collectRdataTargetPreviews(variableSnapshot, rdataLow, rdataHigh, globalAndStaticVariables, this.session, signal);
        }
        memorySnapshot.globals = globals;
        memorySnapshot.statics = statics;

        
        for (const [frameIndex, frame] of stackFrames.entries()) {
            // Skip frames such as C runtime startup frames.
            if (
                frame.source?.origin === "disassembly" || // CodeLLDB
                frame.source?.presentationHint === "deemphasize" // LLDB DAP
            ) {
                continue;
            }

            signal.throwIfAborted();
            // Request snapshots of this frame's arguments and local variables.
            const variableArgs: DebugProtocol.EvaluateArguments = isCodeLldb
                ? {
                    expression: "/py __import__('json').dumps(variable_snapshot.collect_frame_variables(lldb.frame))",
                    frameId: frame.id
                }
                : {
                    expression: "`eval-python variable_snapshot.collect_frame_variables(lldb.debugger.GetSelectedTarget().GetProcess()" +
                        `.GetThreadByID(${stoppedThreadId}).GetFrameAtIndex(${frameIndex}))`
                };
            const variableResponse: DebugProtocol.EvaluateResponse["body"] =
                await this.session.customRequest("evaluate", variableArgs);

            const frameVariablesJson = isCodeLldb ? JSON.parse(variableResponse.result) as string : variableResponse.result;
            const frameVariableSnapshots = JSON.parse(frameVariablesJson) as VariableSnapshot[];
            
            // Determine each variable's memory region from its address.
            for (const variableSnapshot of frameVariableSnapshots) {
                const address = BigInt(variableSnapshot.address);
                variableSnapshot.memoryRegion = stackBounds.stackLow <= address && address < stackBounds.stackHigh
                    ? "stack"
                    : "unknown";
                // Preview bytes when a char pointer points into .rdata outside the collected variables.
                await collectRdataTargetPreviews(variableSnapshot, rdataLow, rdataHigh, globalAndStaticVariables, this.session, signal);
            }
            memorySnapshot.frames.push({ frameId: frame.id, name: frame.name, variables: frameVariableSnapshots });
        }

        // Collect the completed heap blocks.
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