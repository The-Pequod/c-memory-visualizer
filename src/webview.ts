import * as vscode from 'vscode';

export class WebviewTest {

    public static create(context: vscode.ExtensionContext) {

        const panel = vscode.window.createWebviewPanel(
            'webviewTest',
            'Webview Test', // 웹뷰 제목
            vscode.ViewColumn.Beside, // 현재 편집기 옆에 패널을 열도록 지정
            {
                enableScripts: true // 뷰 내부에서 자바스크립트 실행 허용
            }
        );

        panel.webview.html = this.getHtml(); // HTML 문자열을 반환 결과를 웹뷰에 전달

        return panel;
    }

    private static getHtml(): string { // 웹뷰에 HTML 문서를 문자열로 반환

        return `
            <!DOCTYPE html>
            <html lang="ko">

            <head>
                <meta charset="UTF-8">

                <meta
                    name="viewport"
                    content="width=device-width, initial-scale=1.0"
                >

                <title>Webview Test</title>

                <style>
                    body {
                        padding: 20px;

                        color:
                            var(--vscode-editor-foreground);

                        background:
                            var(--vscode-editor-background);

                        font-family:
                            var(--vscode-font-family);
                    }

                    h1 {
                        color:
                            var(--vscode-textLink-foreground);
                    }

                    .box {
                        padding: 20px;

                        border: 1px solid
                            var(--vscode-panel-border);

                        border-radius: 8px;
                    }
                </style>
            </head>

            <body>

                <div class="box">

                    <h1>
                        C Memory Visualizer
                    </h1>

                    <p>
                        Webview 테스트 성공
                    </p>

                    <p>
                        나중에 이곳에 메모리 시각화 UI 추가
                    </p>

                </div>

            </body>

            </html>
        `;
    }
}
