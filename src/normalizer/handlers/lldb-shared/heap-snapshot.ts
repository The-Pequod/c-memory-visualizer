import { DebugSession } from "vscode";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { HeapBlockSnapshot } from "../../memory-snapshot";
    

    // create HeapSnapshots
    export async function createHeapSnapshots(session: DebugSession, frameId?: number): Promise<HeapBlockSnapshot[]>
    {
        //
        const lldbHeapBlockExpr = "/py __import__('json').dumps(heap_tracker.heap_blocks)";
        const lldbDapHeapBlockExpr = "`eval-python heap_tracker.heap_blocks"
        const heapBlockArgs = session.type === "lldb"
            ? { expression: lldbHeapBlockExpr, frameId}
            : { expression: lldbDapHeapBlockExpr}

        // request heap blocks
        const heapBlockResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", heapBlockArgs);
    
        const heapBlocks: {address: string; byteSize: number}[] = session.type === "lldb"
            ? JSON.parse(JSON.parse(heapBlockResponse.result))
            : JSON.parse(heapBlockResponse.result)
        
        const heapBlockSnapshots: HeapBlockSnapshot[] = [];

        for(const block of heapBlocks){

            const heapBlockSnapshot : HeapBlockSnapshot = {
                address: block.address,
                byteSize: block.byteSize,
            };
            heapBlockSnapshots.push(heapBlockSnapshot);
        }
        return heapBlockSnapshots;
    }