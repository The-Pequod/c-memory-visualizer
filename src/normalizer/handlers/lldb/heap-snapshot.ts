import { DebugSession } from "vscode";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { HeapBlockSnapshot } from "../../memory-snapshot";
    

    // create HeapSnapshots
    export async function createHeapSnapshots(session: DebugSession, frameId: number): Promise<HeapBlockSnapshot[]>
    {
        // request heap blocks
        const heapBlockResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "/py __import__('json').dumps(heap_tracker.heap_blocks)",
                frameId: frameId
            });
    
        const heapBlocksJson: string = JSON.parse(heapBlockResponse.result);
        const heapBlocks: {address: string; byteSize: number}[] = JSON.parse(heapBlocksJson);
        
        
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

