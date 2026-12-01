import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import type { HeapBlockSnapshot } from "../snapshot-interfaces";
import { readMemoryAsBase64 } from "./memory-read";

export async function clearHeapValueSnapshots(session: DebugSession, frameId: number, signal: AbortSignal): Promise<void>
{
    signal.throwIfAborted();
    const clearArgs: DebugProtocol.EvaluateArguments = session.type === "cppdbg"
        ? { expression: "-exec python heap_snapshot.clear_heap_value_snapshots()", frameId }
        : session.type === "lldb"
            ? { expression: "/py heap_snapshot.clear_heap_value_snapshots()", frameId }
            : { expression: "`eval-python heap_snapshot.clear_heap_value_snapshots()" };
    await session.customRequest("evaluate", clearArgs);
}

export async function collectHeapBlockSnapshots(session: DebugSession, frameId: number, signal: AbortSignal): Promise<HeapBlockSnapshot[]>
{
    const isGdb = session.type === "cppdbg";
    const isCodeLldb = session.type === "lldb";

    signal.throwIfAborted();
    // Request the tracked heap blocks.
    const heapBlockArgs: DebugProtocol.EvaluateArguments = isGdb
        ? {
            expression: "-exec python import json; print(json.dumps(heap_snapshot.heap_blocks))",
            frameId
        }
        : isCodeLldb
            ? {
                expression: "/py __import__('json').dumps(heap_snapshot.heap_blocks)",
                frameId
            }
            : {
                expression: "`eval-python heap_snapshot.heap_blocks"
            };
    const heapBlockResponse: DebugProtocol.EvaluateResponse["body"] = await session.customRequest("evaluate", heapBlockArgs);
    signal.throwIfAborted();
    
    const heapBlocksJson: string = isCodeLldb
        ? JSON.parse(heapBlockResponse.result)
        : heapBlockResponse.result;
    const heapBlockSnapshots: HeapBlockSnapshot[] = JSON.parse(heapBlocksJson);

    for (const block of heapBlockSnapshots) {
        if (block.valueSnapshots === undefined) {
            const base64Data = block.byteSize > 0 ? await readMemoryAsBase64(session, block.address, block.byteSize, signal) : "";
            block.rawBytes = Array.from(Buffer.from(base64Data, "base64"));
        }
    }
    return heapBlockSnapshots;
}