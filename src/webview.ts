import * as vscode from 'vscode';

export class Webview {
    public static create() {
        return vscode.window.createWebviewPanel(
            'cMemoryVisualizer',
            'C Memory Visualizer',
            vscode.ViewColumn.Beside
        );
    }
}
    