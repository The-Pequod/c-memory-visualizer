// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { Normalizer } from './normalizer';
import { LldbConfigProvider } from './normalizer/handlers/lldb-shared/lldb-config-provider';
import { GdbConfigProvider } from './normalizer/handlers/cppdbg/gdb-config-provider';
import { Webview } from './webview';
import { snapshot } from 'node:test';
import { MemorySnapshot } from './normalizer/memory-snapshot';

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	
	// register LLDBConfigProvider
	const lldb_provider = new LldbConfigProvider(context);
	const lldb_providerDisposable = vscode.debug.registerDebugConfigurationProvider("lldb", lldb_provider);
	const lldb_dap_providerDisposable = vscode.debug.registerDebugConfigurationProvider("lldb-dap", lldb_provider);
	
	// register GDBConfigProvider
	const gdb_provider = new GdbConfigProvider(context);
	const gdb_providerDisposable = vscode.debug.registerDebugConfigurationProvider("cppdbg", gdb_provider);

	// .exe location for stack query 
	const helperExePath = context.asAbsolutePath("src/os/windows-stack-query.exe");

	//
	let currentPanel: vscode.WebviewPanel | undefined = undefined;
	
	//
	const sendSnapshot = async (snapshot: MemorySnapshot) => {
		if(currentPanel){
			await currentPanel.webview.postMessage(snapshot);
		}
	};
	// Webview Command
	const webviewCommand =
		vscode.commands.registerCommand('cMemoryVisualizer.openView', ()=> {
			if(currentPanel){
				currentPanel.reveal();
			} 
			else{
				currentPanel = Webview.create();
				currentPanel.onDidDispose(() => {
					currentPanel = undefined;
				});
			}		
		});

	// tracker를 공급할 factory 생성
	const memory_tracker_factory = new DapStoppedEventTrackerFactory(helperExePath, sendSnapshot);
	const trackerDisposable = vscode.debug.registerDebugAdapterTrackerFactory('*', memory_tracker_factory);

	// 새로 실행된 테스트 창(확장 개발 호스트)이 닫히거나 리로드(Ctrl+R)될 때 트래커가 자동 해제되도록 등록
	context.subscriptions.push(trackerDisposable, lldb_providerDisposable, lldb_dap_providerDisposable, gdb_providerDisposable, webviewCommand);
}


// This method is called when your extension is deactivated
export function deactivate() {}


// tracker 공급을 담당하는 factory 
class DapStoppedEventTrackerFactory implements vscode.DebugAdapterTrackerFactory{

	//
	private readonly helperExePath: string;
	private readonly sendSnapshot: (snapshot: MemorySnapshot) => Promise<void>;
	
	constructor(helperExePath: string, sendSnapshot: (snapshot: MemorySnapshot) => Promise<void>){
		this.helperExePath = helperExePath;
		this.sendSnapshot = sendSnapshot;
	}

	createDebugAdapterTracker(session: vscode.DebugSession): vscode.ProviderResult<vscode.DebugAdapterTracker> {

		if(session.type === "cppdbg" && (session.configuration.MIMode ?? "gdb") !== "gdb")
			return undefined;

		return new DapStoppedEventTracker(session, this.helperExePath, this.sendSnapshot);
	}
}


// DAP 패킷 tracker
class DapStoppedEventTracker implements vscode.DebugAdapterTracker{

	private readonly normalizer : Normalizer;

	/**
	 * @param session 모니터링 대상 디버그 세션
	 */
	constructor(
		session: vscode.DebugSession, 
		helperExePath: string, 
		sendSnapshot: (snapshot: MemorySnapshot) => Promise<void>
	){
		this.normalizer = new Normalizer(session, helperExePath, sendSnapshot);
	}
	
	/**
	 * 디버그 어댑터가 전송하는 DAP 패킷을 가로채 순차적으로 처리합니다.
	 * @param message 디버그 어댑터로부터 수신한 원시 DAP 패킷
	 */
	onDidSendMessage(message: any): void{

    	if (message.type !== "event" || message.event !== "stopped") {
        	return;
    	}
		
    	this.normalizer.handlerStoppedEvent(message).catch((error) => {
        	console.error("[Tracker] 정지 시점 처리 실패:", error);
    	});
	}
}
