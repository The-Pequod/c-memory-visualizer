
import { NormalizedVariable } from "../normalized-variable";
import { DAPPacketHandler } from "./handler-interface";

/**
 * lldb-dap 전용 DAP packet handler
 */

export class LldbDapPacketHandler implements DAPPacketHandler{
    public async normalize(rawPacket: any, session?: any): Promise<NormalizedVariable> {
        return {
            name: "num_lldb_dap",
            type: "int",
            byteSize: 4,
            value: "3",
            address: "0x03"
        };
    }
}