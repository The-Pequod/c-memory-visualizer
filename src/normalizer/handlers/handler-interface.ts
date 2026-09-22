import { NormalizedVariable } from "../normalized-variable";

/** 
 * 모든 handler의 공통 규격
 * v0.1
 */

export interface DAPPacketHandler{

    /**
     * @param rawPacket debug adapter로부터 전달받은 DAP 패킷
     * @param session 능동 조회를 위한 debug session
     * @returns 정규화가 완료된 객체
     */
    normalize(rawPacket: any, session?: any): Promise<NormalizedVariable>;
}

