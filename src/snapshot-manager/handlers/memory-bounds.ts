import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export async function readDataSectionBounds(session: DebugSession, frameId: number, signal: AbortSignal): Promise<{
    dataLow: bigint;
    dataHigh: bigint;
    rdataLow: bigint;
    rdataHigh: bigint;
    bssLow: bigint;
    bssHigh: bigint;
}>
{
    const data = await readSectionBounds(session, ".data", frameId, signal);
    const rdata = await readSectionBounds(session, ".rdata", frameId, signal);
    const bss = await readSectionBounds(session, ".bss", frameId, signal);

    return {
        dataLow: data.low,
        dataHigh: data.high,
        rdataLow: rdata.low,
        rdataHigh: rdata.high,
        bssLow: bss.low,
        bssHigh: bss.high
    };
}

async function readSectionBounds(session: DebugSession, sectionName: string, frameId: number, signal: AbortSignal): Promise<{ low: bigint; high: bigint; }>
{
    signal.throwIfAborted();
    if (session.type === "cppdbg") {
        const args: DebugProtocol.EvaluateArguments = {
            expression: "-exec python import re; " +
                'section = re.search(r"(0x[0-9a-fA-F]+)->(0x[0-9a-fA-F]+)", ' +
                `gdb.execute("maintenance info sections ${sectionName}", to_string=True)); ` +
                'print(" ".join(section.groups()) if section else "0 0")',
            frameId
        };
        const response: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", args);
        signal.throwIfAborted();

        const [low, high] = response.result.trim().split(" ");
        return { low: BigInt(low), high: BigInt(high) };
    }

    const isCodeLldb = session.type === "lldb";
    const addressArgs: DebugProtocol.EvaluateArguments = isCodeLldb
        ? {
            expression: `/py lldb.target.FindModule(lldb.target.GetExecutable()).FindSection("${sectionName}").GetLoadAddress(lldb.target)`,
            frameId
        }
        : {
            expression: "`eval-python lldb.debugger.GetSelectedTarget().FindModule(lldb.debugger.GetSelectedTarget().GetExecutable())" +
                `.FindSection("${sectionName}").GetLoadAddress(lldb.debugger.GetSelectedTarget())`
        };
    const addressResponse: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", addressArgs);
    signal.throwIfAborted();

    const sizeArgs: DebugProtocol.EvaluateArguments = isCodeLldb
        ? {
            expression: `/py lldb.target.FindModule(lldb.target.GetExecutable()).FindSection("${sectionName}").GetByteSize()`,
            frameId
        }
        : {
            expression: "`eval-python lldb.debugger.GetSelectedTarget().FindModule(lldb.debugger.GetSelectedTarget().GetExecutable())" +
                `.FindSection("${sectionName}").GetByteSize()`
        };
    const sizeResponse: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", sizeArgs);
    signal.throwIfAborted();

    const low = BigInt(addressResponse.result);
    const high = low + BigInt(sizeResponse.result);
    return { low, high };
}

const queryStackBounds = promisify(execFile);

export async function readStackBounds(session: DebugSession, helperExePath: string, threadId: number, frameId: number,
    signal: AbortSignal): Promise<{ stackLow: bigint; stackHigh: bigint; }>
{
    const isGdb = session.type === "cppdbg";
    const isCodeLldb = session.type === "lldb";
    signal.throwIfAborted();
    const pidArgs: DebugProtocol.EvaluateArguments = isGdb
        ? {
            expression: "-exec python print(gdb.selected_inferior().pid)",
            frameId
        }
        : isCodeLldb
            ? {
                expression: "/py lldb.process.GetProcessID()",
                frameId
            }
            : {
                expression: "`eval-python lldb.debugger.GetSelectedTarget().GetProcess().GetProcessID()"
            };
    const pidResponse: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", pidArgs);
    signal.throwIfAborted();

    const stackPointerArgs: DebugProtocol.EvaluateArguments = isGdb
        ? {
            expression: '-exec python print(int(gdb.newest_frame().read_register("sp")))',
            frameId
        }
        : isCodeLldb
            ? {
                expression: "/py lldb.frame.GetSP()",
                frameId
            }
            : {
                expression: "`eval-python lldb.debugger.GetSelectedTarget().GetProcess()" +
                    `.GetThreadByID(${threadId}).GetFrameAtIndex(0).GetSP()`
            };
    const stackPointerResponse: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", stackPointerArgs);
    signal.throwIfAborted();

    const processId = isGdb ? pidResponse.result.trim() : pidResponse.result;
    const stackPointer = isGdb ? stackPointerResponse.result.trim() : stackPointerResponse.result;
    const { stdout } = await queryStackBounds(helperExePath, [processId, stackPointer], { signal });

    const [stackLowHex, stackHighHex] = stdout.split(/\r?\n/);
    return {
        stackLow: BigInt(`0x${stackLowHex}`),
        stackHigh: BigInt(`0x${stackHighHex}`)
    };
}