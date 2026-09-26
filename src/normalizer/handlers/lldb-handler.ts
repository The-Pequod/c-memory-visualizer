
import { NormalizedVariable } from "../normalized-variable";
import { DAPPacketHandler } from "./handler-interface";

/**
 * lldb 전용 DAP packet handler
 */

export class LldbPacketHandler implements DAPPacketHandler{
    public async normalize(rawPacket: any, session?: any): Promise<NormalizedVariable> {
        return {
            name: "num_lldb",
            type: "int",
            byteSize: 4,
            value: "2",
            address: "0x02"
        }
    }
}