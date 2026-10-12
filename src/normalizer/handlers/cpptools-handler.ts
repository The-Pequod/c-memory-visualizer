
import { MemorySnapshot } from "../memory-snapshot";
import { DAPPacketHandler } from "./handler-interface";

/**
 * cppdbg / cppvsdbg 전용 DAP packet handler
 */

export class CpptoolsPacketHandler implements DAPPacketHandler{
    
    constructor(private readonly helperExePath: string){}

    public async normalize(rawPacket: any, session?: any): Promise<void> {
       
    }
}