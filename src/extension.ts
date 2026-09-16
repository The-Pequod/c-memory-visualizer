// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

// DAP 패킷 모니터링 tracker
class MemoryTracker implements vscode.DebugAdapterTracker{

	// editor -> adapter 방향 패킷 logging
	onWillReceiveMessage(message: any): void {
		console.log("[editor -> adapter]", message);
	}
	// adapter -> editor 방향 패킷 logging
	onDidSendMessage(message: any): void{
		console.log("[adapter -> editor]", message);
	}
}

// memory tracker 공급을 담당하는 factory 
class MemoryTrackerFactory implements vscode.DebugAdapterTrackerFactory{

	// memory tracker 생성 후 반환
	createDebugAdapterTracker(session: vscode.DebugSession): vscode.ProviderResult<vscode.DebugAdapterTracker> {
		return new MemoryTracker();
	}
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// memory tracker를 공급할 factory 생성
	const memory_tracker_factory = new MemoryTrackerFactory();
	// factory 등록(모든 debug types 대상)
	const trackerDisposable = vscode.debug.registerDebugAdapterTrackerFactory('*', memory_tracker_factory)

	// Use the console to output diagnostic information (console.log) and errors (console.error)
	// This line of code will only be executed once when your extension is activated
	console.log('Congratulations, your extension "c-memory-visualizer" is now active!');

	// The command has been defined in the package.json file
	// Now provide the implementation of the command with registerCommand
	// The commandId parameter must match the command field in package.json
	const disposable = vscode.commands.registerCommand('c-memory-visualizer.helloWorld', () => {
		// The code you place here will be executed every time your command is executed
		// Display a message box to the user
		vscode.window.showInformationMessage('Hello World from C Memory Visualizer!');
	});

	context.subscriptions.push(disposable, trackerDisposable);
}

// This method is called when your extension is deactivated
export function deactivate() {}
