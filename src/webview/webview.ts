import * as vscode from 'vscode';
import { readFileSync } from 'node:fs';
import type { MemorySnapshot } from '../snapshot-manager/snapshot-interfaces';


export class Webview
{
    private readonly context: vscode.ExtensionContext;
    private currentPanel: vscode.WebviewPanel | undefined;
    private webviewLoadId = 0; // Changes the HTML to trigger reloading and matches ready messages to the current document.
    private state: "inactive" | "loading" | "ready" = "inactive";
    private bufferedSnapshot?: MemorySnapshot;

    constructor(
        context: vscode.ExtensionContext,
        hasTrackedSession: () => boolean,
        private readonly cancelSnapshot: () => void
    )
    {
        this.context = context;

        this.context.subscriptions.push(
            vscode.commands.registerCommand('cMemoryVisualizer.openView', () => this.openWebviewPanel(hasTrackedSession()))
        );
    }

    private openWebviewPanel(hasTrackedSession: boolean): void
    {
        if (this.currentPanel) {
            this.currentPanel.reveal();
            return;
        }

        // Create a new panel if none exists.
        this.currentPanel = vscode.window.createWebviewPanel(
            'cMemoryVisualizer',
            'C Memory Visualizer',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true, // Allow JavaScript to run in the webview.
                retainContextWhenHidden: true // Preserve the document and its state while the panel is hidden.
            }
        );
        this.currentPanel.onDidDispose(() => 
        {
            this.currentPanel = undefined;
            this.deactivate();
            this.cancelSnapshot();   // Cancel snapshot collection and discard any snapshot waiting to be sent.
        });
        this.currentPanel.webview.onDidReceiveMessage(async message => // Handle messages posted by scripts in the webview.
        {
            if (message.type === "ready" && this.state === "loading" && message.webviewLoadId === this.webviewLoadId) {
                this.state = "ready";
                await this.postBufferedSnapshot();
            }
        });

        if (hasTrackedSession) {
            this.loadWebviewHtml();
            return;
        }

        // Show the idle page while waiting for debugging to start.
        const idleHtmlFilePath = this.context.asAbsolutePath('src/webview/views/idle-view.html');
        this.currentPanel.webview.html = readFileSync(idleHtmlFilePath, 'utf8');
    }

    // Prepare the memory view when a tracked session starts or its panel opens.
    public loadWebviewHtml(): void
    {
        if (!this.currentPanel) {
            return;
        }
        
        ++this.webviewLoadId;
        const webview = this.currentPanel.webview;

        const memoryViewHtmlFilePath = this.context.asAbsolutePath('src/webview/views/memory-view.html');   
        const webviewDirectoryUri = vscode.Uri.joinPath(this.context.extensionUri, 'src', 'webview');
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDirectoryUri, 'webview.js'));
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDirectoryUri, 'views', 'memory-view.css'));   
        
        const htmlContent = readFileSync(memoryViewHtmlFilePath, 'utf8');

        // Load the memory view for the current debug session.
        webview.html = htmlContent
            .replace('{{webviewLoadId}}', String(this.webviewLoadId))
            .replace('{{scriptUri}}', scriptUri.toString())
            .replace('{{styleUri}}', styleUri.toString());
        
        this.state = "loading";
    }

    public deactivate(): void
    {
        this.state = "inactive";
    }

    public isActive(): boolean
    {
        return this.state !== "inactive";
    }

    public async sendSnapshot(memorySnapshot: MemorySnapshot): Promise<void>
    {
        this.bufferedSnapshot = memorySnapshot;
        await this.postBufferedSnapshot();
    }

    // Called when snapshot collection completes or when the webview becomes ready.
    // The buffer holds the latest snapshot until the webview is ready to receive it.
    private async postBufferedSnapshot(): Promise<void>
    {
        const memorySnapshot = this.bufferedSnapshot;
        if (this.state === "ready" && memorySnapshot) {
            this.bufferedSnapshot = undefined;
            await this.currentPanel!.webview.postMessage({ memorySnapshot });
        }
    }

    public clearPendingSnapshot(): void
    {
        this.bufferedSnapshot = undefined;
    }
}
