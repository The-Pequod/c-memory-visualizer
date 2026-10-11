// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { Normalizer } from './normalizer';
import { WebviewTest } from './webview'; // 추가된 코드

/**
 * DAP 패킷 모니터링 tracker
 */
class MemoryTracker implements vscode.DebugAdapterTracker{

	private readonly normalizer : Normalizer;

	/** 패킷이 도착한 순서대로 순차 처리되도록 보장하는 비동기 작업 큐 (Promise 체인) */
	private packetQueue: Promise<void> = Promise.resolve();

	/**
	 * @param session 모니터링 대상 디버그 세션	
	 */
	constructor(session: vscode.DebugSession){
		this.normalizer = new Normalizer(session);
	}
 
	/**
	 * 디버그 어댑터가 전송하는 DAP 패킷을 가로채 순차적으로 처리합니다.
	 * @param message 디버거 어댑터로부터 수신한 원시 DAP 패킷
	 */
	onDidSendMessage(message: any): void{

		// 패킷 도착 순서대로 처리되도록 작업 대기열(Promise 체인) 뒤에 연결
		this.packetQueue = this.packetQueue
			.then(async () => {
				// 패킷을 정규화/후처리 파이프라인에 전달하고 가공된 결과를 출력
				const normalizedVariable = await this.normalizer.handlePacket(message);
				console.log(normalizedVariable);
			})
			// 특정 패킷 처리가 실패해도 후속 패킷 대기열이 멈추지 않도록 예외 처리
			.catch((error) => {
				console.error("[Tracker] 패킷 처리 실패:", error);
			});
	}
}

// memory tracker 공급을 담당하는 factory 
class MemoryTrackerFactory implements vscode.DebugAdapterTrackerFactory{

	// memory tracker 생성 후 반환
	createDebugAdapterTracker(session: vscode.DebugSession): vscode.ProviderResult<vscode.DebugAdapterTracker> {
		return new MemoryTracker(session);
	}
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// memory tracker를 공급할 factory 생성
	const memory_tracker_factory = new MemoryTrackerFactory();
	// factory 등록(모든 debug types 대상)
	const trackerDisposable = vscode.debug.registerDebugAdapterTrackerFactory('*', memory_tracker_factory)

	// 새로 실행된 테스트 창(확장 개발 호스트)이 닫히거나 리로드(Ctrl+R)될 때 트래커가 자동 해제되도록 등록
	context.subscriptions.push(trackerDisposable);

	// Webview 테스트 명령어 등록 추가 
    const webviewCommand =
        vscode.commands.registerCommand(
            'memoryVisualizer.testWebview', // package.json command와 동일
            () => { // 사용자가 명령어를 실행했을 때 아래 함수 호출
                WebviewTest.create(context);
            }
        );

    context.subscriptions.push(webviewCommand); // registerCommand가 반환한 등록 객체를 확장 프로그램의 context.subscriptions에 추가
}

// This method is called when your extension is deactivated
export function deactivate() {}
