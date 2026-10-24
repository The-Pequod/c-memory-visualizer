import { DebugSession } from "vscode";
import { MemorySnapshot } from "../memory-snapshot";
import { DAPPacketHandler } from "./handler-interface";

/**
 * lldb-dap 전용 DAP packet handler
 */

export class LldbDapPacketHandler implements DAPPacketHandler{
    
    private readonly session: DebugSession;
    private readonly helperExePath: string;
    
    constructor(session: DebugSession, helperExePath: string){
        this.session = session;
        this.helperExePath = helperExePath;
    }
    
    public async collectSnapshot(rawPacket: any): Promise<MemorySnapshot> {
        
        const snapshot: MemorySnapshot = {
            threads: [{
                threadId: rawPacket.body.threadId,
                frames: [],
            }],
            statics: {variables: []},
            globals: {variables: []},
            heapBlockSnapshots: []
        };

        return snapshot;
    }
}