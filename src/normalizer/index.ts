import * as vscode from 'vscode';
import { DAPPacketHandler } from "./handlers/handler-interface";
import { CppdbgPacketHandler } from "./handlers/cppdbg/cppdbg-handler";
import { LldbPacketHandler } from "./handlers/lldb-shared/lldb-handler";
import { PostProcessor } from "./post-processor";
import { MemorySnapshot } from "./memory-snapshot";

/**
 * 디버거 세션에 맞는 핸들러를 생성하고
 * 수신된 DAP 패킷을 정규화 및 후처리 파이프라인으로 전달하는 클래스
 */
export class Normalizer{

    private readonly session : vscode.DebugSession;
    private readonly handler : DAPPacketHandler;
    private readonly sendSnapshot: (sendSnapshot: MemorySnapshot) => Promise<void>;
    private readonly postProcessor : PostProcessor;

    /**
     * @param session 모니터링 대상 디버그 세션
     */
    constructor(
        session: vscode.DebugSession, 
        helperExePath: string, 
        sendSnashot: (snapshot: MemorySnapshot) => Promise<void>
    ){
        this.session = session;
        this.handler = this.createHandler(session.type, helperExePath);
        this.sendSnapshot = sendSnashot;
        this.postProcessor = new PostProcessor();
    }
    
    /**
     * 디버그 어댑터 종류에 적합한 DAP 패킷 핸들러를 생성합니다.
     * @param sessionType 디버그 어댑터 종류(예: 'cppdbg', 'lldb' 등)
     * @returns 해당 디버그 어댑터 전용 패킷 핸들러 객체
     * @throws 지원하지 않는 디버그 어댑터일 경우 에러 발생
     */
    private createHandler(sessionType: string, helperExePath: string): DAPPacketHandler{

        switch (sessionType){

            case "cppdbg":
                return new CppdbgPacketHandler(this.session, helperExePath);

            case "lldb":
            case "lldb-dap":
                return new LldbPacketHandler(this.session,helperExePath);

            default:
                throw new Error(`지원하지 않는 디버거 세션 타입: ${sessionType}`);
        }
    }

    /**
     * 원시 DAP 패킷을 정규화 및 후처리하여 최종 변수 정보로 가공합니다.
     * @param rawPacket 원시 DAP 패킷
     * @returns 후처리가 완료된 최종 변수 정보
     */
    public async handlerStoppedEvent(rawPacket: any): Promise<void>{

        const memorySnapshot: MemorySnapshot = await this.handler.collectSnapshot(rawPacket);

        const finalMemorySnapshot: MemorySnapshot = this.postProcessor.process(memorySnapshot);

        console.log(JSON.stringify(finalMemorySnapshot, null, 2));
        this.sendSnapshot(finalMemorySnapshot);
    }
}