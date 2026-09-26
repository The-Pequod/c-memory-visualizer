
import { NormalizedVariable } from "../normalized-variable";
import { DAPPacketHandler } from "./handler-interface";

/**
 * cppdbg / cppvsdbg 전용 DAP packet handler
 */

export class CpptoolsPacketHandler implements DAPPacketHandler{
    public async normalize(rawPacket: any, session?: any): Promise<NormalizedVariable> {
        return {
            name: "num_cpptools",
            type: "int",
            byteSize: 4,
            value: "1",
            address: "0x01"
        }
    }
}