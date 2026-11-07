import * as vscode from 'vscode';

export class Webview {
    public static create() {
        const panel = vscode.window.createWebviewPanel(
            'cMemoryVisualizer',
            'C Memory Visualizer',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true
            }
        );
        panel.webview.html = this.getWebviewContent();
        return panel;
    }

    private static getWebviewContent(): string{
        return `
            <!DOCTYPE html>
            <html>
                <body>
                    <script>
                        window.addEventListener("message", (event) => {
                            const snapshot = event.data;
                            document.body.textContent = JSON.stringify(snapshot, null, 2);
                            document.body.style.whiteSpace = "pre-wrap";
                        })
                    </script>
                </body>
            </html>
        `;
    }
}
    