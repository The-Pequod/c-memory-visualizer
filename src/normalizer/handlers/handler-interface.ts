import { NormalizedVariable } from "../normalized-variable";

/** 
 * 모든 handler의 공통 규격
 * v0.1
 */

export interface DAPPacketHandler{

    /**
     * DAP 패킷 내용을 NormalizedVariable에 맞게 정규화합니다.
     * @param rawPacket 디버그 어댑터로부터 전달받은 DAP 패킷
     * @param session 능동 조회를 위한 디버그 세션
     * @returns 공통 규격으로 정규화된 변수 정보
     */
    normalize(rawPacket: any, session?: any): Promise<NormalizedVariable>;
}

