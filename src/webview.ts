import * as vscode from 'vscode';

export class WebviewTest {
    public static create(context: vscode.ExtensionContext) {
        const panel = vscode.window.createWebviewPanel(
            'cMemoryVisualizer',
            'C Memory Visualizer',
            vscode.ViewColumn.Beside,
            {
                enableScripts: true,
                retainContextWhenHidden: true
            }
        );

        panel.webview.html = this.getHtml();
        return panel;
    }

    private static getHtml(): string {
        return `
            <!DOCTYPE html>
            <html lang="ko">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>C Memory Visualizer</title>
                <style>
                    :root {
                        --bg-base: var(--vscode-editor-background, #1e1e2e);
                        --card-bg: var(--vscode-sideBar-background, #181825);
                        --frame-bg: var(--vscode-editorWidget-background, rgba(255, 255, 255, 0.04));
                        --cell-bg: var(--vscode-input-background, #1e1e2e);
                        --border-subtle: var(--vscode-panel-border, #313244);
                        --border-cell: var(--vscode-editorWidget-border, #45475a);
                        
                        --text-primary: var(--vscode-editor-foreground, #cdd6f4);
                        --text-muted: var(--vscode-descriptionForeground, #a6adc8);
                        --code-font: var(--vscode-editor-font-family, 'Fira Code', Consolas, monospace);
                        
                        /* C 언어 구문 강조 토큰 */
                        --syn-type: var(--vscode-symbolIcon-typeParameterForeground, #4ec9b0);
                        --syn-name: var(--vscode-symbolIcon-variableForeground, #9cdcfe);
                        --syn-val-num: var(--vscode-debugTokenExpression-number, #b5cea8);
                        --syn-val-str: var(--vscode-debugTokenExpression-string, #ce9178);
                        --syn-ptr: var(--vscode-textLink-foreground, #38bdf8);

                        /* 화살표 목적별 컬러 */
                        --arrow-stack: #fbbf24;
                        --arrow-heap: #38bdf8;
                        --arrow-rdata: #c084fc;
                    }

                    * {
                        box-sizing: border-box;
                    }

                    body {
                        margin: 0;
                        padding: 24px 32px;
                        background: var(--bg-base);
                        color: var(--text-primary);
                        font-family: var(--vscode-font-family, -apple-system, sans-serif);
                        user-select: none;
                        overflow-x: auto;
                    }

                    /* 2x2 반응형 메모리 보드 */
                    .memory-board {
                        position: relative;
                        display: grid;
                        grid-template-columns: 440px 380px;
                        gap: 28px 48px;
                        align-items: flex-start;
                        min-width: 880px;
                    }

                    .region-wrapper {
                        background: var(--card-bg);
                        border: 1px solid var(--border-subtle);
                        border-radius: 8px;
                        padding: 16px;
                        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
                    }

                    .region-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 12px;
                        padding-bottom: 6px;
                        border-bottom: 1px solid var(--border-subtle);
                    }

                    .region-title {
                        font-size: 13px;
                        font-weight: 700;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                        display: flex;
                        align-items: center;
                        gap: 6px;
                    }

                    .region-badge {
                        font-size: 10px;
                        padding: 2px 6px;
                        border-radius: 4px;
                        font-family: var(--code-font);
                        background: var(--border-subtle);
                        color: var(--text-muted);
                    }

                    /* 스택 프레임 카드 */
                    .frame-card {
                        background: var(--frame-bg);
                        border: 1px solid var(--border-subtle);
                        border-radius: 6px;
                        padding: 12px;
                        margin-bottom: 14px;
                        position: relative;
                    }

                    .frame-card:last-child {
                        margin-bottom: 0;
                    }

                    .frame-badge {
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        background: #45475a;
                        color: #ffffff;
                        font-size: 11px;
                        font-weight: 600;
                        padding: 2px 8px;
                        border-radius: 4px;
                        margin-bottom: 10px;
                        font-family: var(--code-font);
                    }

                    .table-header {
                        display: flex;
                        font-size: 10px;
                        color: var(--text-muted);
                        margin-bottom: 6px;
                        font-family: var(--code-font);
                        text-transform: uppercase;
                    }

                    .table-header .addr-lbl {
                        width: 74px;
                    }

                    /* 메모리 슬롯 행 그리드 */
                    .mem-row {
                        display: flex;
                        align-items: center;
                        margin-bottom: 6px;
                        position: relative;
                        transition: transform 0.15s ease;
                    }

                    .mem-row:hover {
                        transform: translateX(2px);
                    }

                    .mem-addr {
                        width: 74px;
                        font-size: 11px;
                        color: var(--text-muted);
                        font-family: var(--code-font);
                        letter-spacing: -0.3px;
                    }

                    .mem-cell-wrap {
                        flex: 1;
                        display: flex;
                        background: var(--cell-bg);
                        border: 1px solid var(--border-cell);
                        border-radius: 5px;
                        height: 38px;
                        position: relative;
                        transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                        overflow: visible;
                    }

                    /* 포인터 Hover 시 타깃 하이라이트 효과 */
                    .mem-cell-wrap.active-target {
                        border-color: #fbbf24 !important;
                        box-shadow: 0 0 12px rgba(251, 191, 36, 0.45);
                    }

                    .mem-cell-wrap.active-source {
                        border-color: var(--syn-ptr) !important;
                        box-shadow: 0 0 10px rgba(56, 189, 248, 0.35);
                    }

                    .cell-name-type {
                        width: 50%;
                        border-right: 1px solid var(--border-cell);
                        display: flex;
                        flex-direction: column;
                        justify-content: center;
                        padding: 0 8px;
                        font-family: var(--code-font);
                        line-height: 1.25;
                        overflow: hidden;
                    }

                    .cell-type {
                        color: var(--syn-type);
                        font-size: 10px;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }

                    .cell-name {
                        color: var(--syn-name);
                        font-size: 11px;
                        font-weight: 600;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }

                    .cell-value {
                        flex: 1;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-family: var(--code-font);
                        font-size: 12px;
                        padding: 0 6px;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }

                    .val-num { color: var(--syn-val-num); font-weight: 600; }
                    .val-str { color: var(--syn-val-str); }
                    .val-ptr { color: var(--syn-ptr); font-weight: 600; }

                    /* 힙 블록 */
                    .heap-block {
                        display: flex;
                        align-items: center;
                        margin-bottom: 8px;
                        position: relative;
                    }

                    .heap-block .mem-cell-wrap {
                        height: 40px;
                    }

                    /* 앵커 연결점 */
                    .anchor {
                        position: absolute;
                        width: 6px;
                        height: 6px;
                        background: var(--border-cell);
                        border: 1px solid var(--card-bg);
                        border-radius: 50%;
                        top: 50%;
                        transform: translateY(-50%);
                        z-index: 5;
                        transition: background-color 0.2s;
                    }

                    .anchor-right { right: -4px; }
                    .anchor-left { left: -4px; }

                    .mem-cell-wrap:hover .anchor {
                        background: var(--syn-ptr);
                    }

                    /* SVG 곡선 레이어 */
                    #svg-layer {
                        position: absolute;
                        top: 0;
                        left: 0;
                        width: 100%;
                        height: 100%;
                        pointer-events: none;
                        z-index: 20;
                    }

                    path.pointer-line {
                        fill: none;
                        stroke-width: 1.6;
                        opacity: 0.75;
                        transition: stroke-width 0.2s, opacity 0.2s, filter 0.2s;
                    }

                    path.pointer-line.highlighted {
                        stroke-width: 2.8 !important;
                        opacity: 1 !important;
                        filter: drop-shadow(0 0 4px currentColor);
                    }

                    /* 화살표 목적별 색상 */
                    path.arrow-stack { stroke: var(--arrow-stack); }
                    path.arrow-heap { stroke: var(--arrow-heap); }
                    path.arrow-rdata { stroke: var(--arrow-rdata); }
                </style>
            </head>
            <body>
                <div class="memory-board" id="memory-board">
                    <!-- SVG 화살표 레이어 및 마커(촉) 정의 -->
                    <svg id="svg-layer">
                        <defs>
                            <marker id="arrow-stack" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--arrow-stack)" />
                            </marker>
                            <marker id="arrow-heap" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--arrow-heap)" />
                            </marker>
                            <marker id="arrow-rdata" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--arrow-rdata)" />
                            </marker>
                        </defs>
                    </svg>

                    <!-- 1열 상단: Stack -->
                    <div class="region-wrapper">
                        <div class="region-header">
                            <div class="region-title">Stack <span>⚙️</span></div>
                            <span class="region-badge">High → Low (LIFO)</span>
                        </div>
                        <div id="stack-region"></div>
                    </div>

                    <!-- 2열 상단: Heap -->
                    <div class="region-wrapper">
                        <div class="region-header">
                            <div class="region-title">Heap <span>📦</span></div>
                            <span class="region-badge">Dynamic (malloc)</span>
                        </div>
                        <div class="table-header">
                            <span class="addr-lbl">address</span>
                        </div>
                        <div id="heap-list"></div>
                    </div>

                    <!-- 1열 하단: Data -->
                    <div class="region-wrapper">
                        <div class="region-header">
                            <div class="region-title">Data (.data) <span>📝</span></div>
                            <span class="region-badge">Read / Write</span>
                        </div>
                        <div class="table-header">
                            <span class="addr-lbl">address</span>
                        </div>
                        <div id="data-list"></div>
                    </div>

                    <!-- 2열 하단: Rdata -->
                    <div class="region-wrapper">
                        <div class="region-header">
                            <div class="region-title">Rdata (.rdata) <span>🔒</span></div>
                            <span class="region-badge">Read-Only</span>
                        </div>
                        <div class="table-header">
                            <span class="addr-lbl">address</span>
                        </div>
                        <div id="rdata-list"></div>
                    </div>
                </div>

                <script>
                    const rawData = {
                        "threads": [
                            {
                                "threadId": 28740,
                                "frames": [
                                    {
                                        "frameId": 1001,
                                        "name": "foo",
                                        "variables": [
                                            {
                                                "scopeName": "Local",
                                                "name": "localnum",
                                                "type": "int",
                                                "byteSize": 4,
                                                "value": "32759",
                                                "address": "0x1000FFCD4",
                                                "memoryRegion": "stack"
                                            }
                                        ]
                                    },
                                    {
                                        "frameId": 1002,
                                        "name": "main",
                                        "variables": [
                                            {
                                                "scopeName": "Local",
                                                "name": "localnum",
                                                "type": "int",
                                                "byteSize": 4,
                                                "value": "1",
                                                "address": "0x1000FFD10",
                                                "memoryRegion": "stack"
                                            },
                                            {
                                                "scopeName": "Local",
                                                "name": "localPtr",
                                                "type": "int *",
                                                "byteSize": 8,
                                                "value": "0x1000FFD10",
                                                "address": "0x1000ffd08",
                                                "targetAddress": "0x1000FFD10",
                                                "targetValue": "1",
                                                "memoryRegion": "stack"
                                            },
                                            {
                                                "scopeName": "Local",
                                                "name": "heapPtr",
                                                "type": "int *",
                                                "byteSize": 8,
                                                "value": "0x12CE1EAD040",
                                                "address": "0x1000ffd00",
                                                "targetAddress": "0x12CE1EAD040",
                                                "targetValue": "42",
                                                "memoryRegion": "stack"
                                            }
                                        ]
                                    }
                                ]
                            }
                        ],
                        "statics": {
                            "variables": [
                                {
                                    "scopeName": "Static",
                                    "name": "count[0]",
                                    "type": "int",
                                    "byteSize": 4,
                                    "value": "20",
                                    "address": "0x7FF769D13018",
                                    "memoryRegion": "data"
                                },
                                {
                                    "scopeName": "Static",
                                    "name": "count[1]",
                                    "type": "int",
                                    "byteSize": 4,
                                    "value": "30",
                                    "address": "0x7FF769D1301C",
                                    "memoryRegion": "data"
                                },
                                {
                                    "scopeName": "Static",
                                    "name": "count[2]",
                                    "type": "int",
                                    "byteSize": 4,
                                    "value": "10",
                                    "address": "0x7FF769D13020",
                                    "memoryRegion": "data"
                                }
                            ]
                        },
                        "globals": {
                            "variables": [
                                {
                                    "scopeName": "Global",
                                    "name": "limit",
                                    "type": "const int",
                                    "byteSize": 4,
                                    "value": "100",
                                    "address": "0x7FF769BFF000",
                                    "memoryRegion": "rdata"
                                },
                                {
                                    "scopeName": "Global",
                                    "name": "buffer",
                                    "type": "char[1MB]",
                                    "byteSize": 1048576,
                                    "value": "\\"\\\\U00000001\\\"...",
                                    "address": "0x7FF769C13010",
                                    "memoryRegion": "data"
                                },
                                {
                                    "scopeName": "Global",
                                    "name": "ptr",
                                    "type": "const char *",
                                    "byteSize": 8,
                                    "value": "0x7FF769BFF004",
                                    "address": "0x7FF769D13010",
                                    "targetAddress": "0x7FF769BFF004",
                                    "targetValue": "\\"hello\\"",
                                    "memoryRegion": "data"
                                },
                                {
                                    "scopeName": "Global",
                                    "name": "test",
                                    "type": "int",
                                    "byteSize": 4,
                                    "value": "1",
                                    "address": "0x7FF769C13000",
                                    "memoryRegion": "data"
                                }
                            ]
                        }
                    };

                    function cleanAddr(addr) {
                        return addr ? addr.toLowerCase().trim() : '';
                    }

                    function formatAddr(addr) {
                        if (!addr || addr === '0x0') return addr;
                        if (addr.length > 7) {
                            return '0x' + addr.slice(-4).toUpperCase();
                        }
                        return addr;
                    }

                    // 값 유형에 따라 CSS 클래스 결정
                    function getValueClass(val, isPointer) {
                        if (isPointer) return 'val-ptr';
                        if (val.startsWith('"') || val.startsWith("'")) return 'val-str';
                        return 'val-num';
                    }

                    function createRowHtml(v) {
                        const isPointer = v.type && v.type.includes('*');
                        const displayVal = isPointer ? formatAddr(v.value) : v.value;
                        const key = cleanAddr(v.address);
                        const valClass = getValueClass(v.value, isPointer);

                        return \`
                            <div class="mem-row" id="row-\${key}">
                                <div class="mem-addr">\${formatAddr(v.address)}</div>
                                <div class="mem-cell-wrap" id="cell-\${key}" data-addr="\${key}">
                                    <div class="cell-name-type">
                                        <span class="cell-type">\${v.type}</span>
                                        <span class="cell-name">\${v.name}</span>
                                    </div>
                                    <div class="cell-value \${valClass}" title="\${v.value}">\${displayVal}</div>
                                    <div class="anchor anchor-right" id="anchor-out-\${key}"></div>
                                    <div class="anchor anchor-left" id="anchor-in-\${key}"></div>
                                </div>
                            </div>
                        \`;
                    }

                    let currentPointers = [];

                    function render() {
                        const stackContainer = document.getElementById('stack-region');
                        const heapContainer = document.getElementById('heap-list');
                        const dataContainer = document.getElementById('data-list');
                        const rdataContainer = document.getElementById('rdata-list');

                        stackContainer.innerHTML = '';
                        heapContainer.innerHTML = '';
                        dataContainer.innerHTML = '';
                        rdataContainer.innerHTML = '';

                        currentPointers = [];
                        const heapAllocations = [];

                        // 1. Stack 렌더링
                        rawData.threads[0].frames.forEach(frame => {
                            const frameEl = document.createElement('div');
                            frameEl.className = 'frame-card';

                            let html = \`
                                <div class="frame-badge">⚡ \${frame.name}()</div>
                                <div class="table-header">
                                    <span class="addr-lbl">address</span>
                                </div>
                            \`;

                            frame.variables.forEach(v => {
                                html += createRowHtml(v);

                                const isPointer = v.type.includes('*');
                                if (isPointer && v.targetAddress && v.targetAddress !== '0x0') {
                                    const isHeap = v.name.toLowerCase().includes('heap');
                                    currentPointers.push({
                                        from: cleanAddr(v.address),
                                        to: cleanAddr(v.targetAddress),
                                        type: isHeap ? 'heap' : 'stack'
                                    });

                                    if (isHeap) {
                                        heapAllocations.push({
                                            address: v.targetAddress,
                                            value: v.targetValue || '42'
                                        });
                                    }
                                }
                            });

                            frameEl.innerHTML = html;
                            stackContainer.appendChild(frameEl);
                        });

                        // 2. Heap 렌더링
                        const allHeapBlocks = [
                            { address: "0x12CE1EAD01C", value: "70.0" },
                            { address: "0x12CE1EAD014", value: "60.0" },
                            ...heapAllocations
                        ];

                        allHeapBlocks.forEach(h => {
                            const heapBlock = document.createElement('div');
                            heapBlock.className = 'heap-block';
                            const key = cleanAddr(h.address);
                            heapBlock.id = 'row-' + key;
                            heapBlock.innerHTML = \`
                                <div class="mem-addr">\${formatAddr(h.address)}</div>
                                <div class="mem-cell-wrap" id="cell-\${key}" data-addr="\${key}">
                                    <div class="cell-value val-num">\${h.value}</div>
                                    <div class="anchor anchor-left" id="anchor-in-\${key}"></div>
                                    <div class="anchor anchor-right" id="anchor-out-\${key}"></div>
                                </div>
                            \`;
                            heapContainer.appendChild(heapBlock);
                        });

                        // 3. Data & Rdata 렌더링
                        const allNonStackVars = [
                            ...rawData.statics.variables,
                            ...rawData.globals.variables
                        ];

                        allNonStackVars.forEach(v => {
                            if (v.type.includes('*') && v.targetAddress && v.targetAddress !== '0x0') {
                                currentPointers.push({
                                    from: cleanAddr(v.address),
                                    to: cleanAddr(v.targetAddress),
                                    type: 'rdata'
                                });

                                const exists = allNonStackVars.some(item => cleanAddr(item.address) === cleanAddr(v.targetAddress));
                                if (!exists) {
                                    allNonStackVars.push({
                                        scopeName: "Literal",
                                        name: 'str',
                                        type: "const char[]",
                                        byteSize: 6,
                                        value: v.targetValue || '""',
                                        address: v.targetAddress,
                                        memoryRegion: "rdata"
                                    });
                                }
                            }
                        });

                        allNonStackVars.forEach(v => {
                            if (v.memoryRegion === 'data') {
                                dataContainer.insertAdjacentHTML('beforeend', createRowHtml(v));
                            } else if (v.memoryRegion === 'rdata') {
                                rdataContainer.insertAdjacentHTML('beforeend', createRowHtml(v));
                            }
                        });

                        // 렌더링 후 이벤트 및 화살표 드로잉 바인딩
                        setTimeout(() => {
                            drawArrows(currentPointers);
                            bindInteractions();
                        }, 80);
                    }

                    // 4. SVG 베지에 화살표 곡선 그리기
                    function drawArrows(pointers) {
                        const svg = document.getElementById('svg-layer');
                        const board = document.getElementById('memory-board').getBoundingClientRect();
                        
                        const oldPaths = svg.querySelectorAll('path.pointer-line');
                        oldPaths.forEach(p => p.remove());

                        pointers.forEach(p => {
                            const fromEl = document.getElementById('anchor-out-' + p.from);
                            if (!fromEl) return;

                            const fromCell = document.getElementById('cell-' + p.from);
                            const toCell = document.getElementById('cell-' + p.to);
                            if (!fromCell || !toCell) return;

                            const isSameColumn = Math.abs(fromCell.getBoundingClientRect().left - toCell.getBoundingClientRect().left) < 40;

                            const toEl = isSameColumn 
                                ? document.getElementById('anchor-out-' + p.to) 
                                : document.getElementById('anchor-in-' + p.to);

                            if (!toEl) return;

                            const rFrom = fromEl.getBoundingClientRect();
                            const rTo = toEl.getBoundingClientRect();

                            const x1 = rFrom.left - board.left + 2;
                            const y1 = rFrom.top - board.top + 2;
                            const x2 = rTo.left - board.left + 2;
                            const y2 = rTo.top - board.top + 2;

                            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('class', 'pointer-line arrow-' + p.type);
                            path.setAttribute('id', 'path-' + p.from + '-' + p.to);
                            path.setAttribute('marker-end', 'url(#arrow-' + p.type + ')');

                            let d = '';
                            if (isSameColumn) {
                                // 같은 스택 내부: 우측 바깥으로 둥글게 도는 U자형 루프
                                const loopOffset = 32;
                                d = 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + loopOffset) + ' ' + y1 + ', ' + (x2 + loopOffset) + ' ' + y2 + ', ' + x2 + ' ' + y2;
                            } else {
                                // 다른 영역 간 완만한 곡선 화살표
                                const midX = (x1 + x2) / 2;
                                d = 'M ' + x1 + ' ' + y1 + ' C ' + midX + ' ' + y1 + ', ' + midX + ' ' + y2 + ', ' + x2 + ' ' + y2;
                            }

                            path.setAttribute('d', d);
                            svg.appendChild(path);
                        });
                    }

                    // 5. 마우스 Hover 인터랙션 바인딩
                    function bindInteractions() {
                        currentPointers.forEach(p => {
                            const sourceCell = document.getElementById('cell-' + p.from);
                            const targetCell = document.getElementById('cell-' + p.to);
                            const path = document.getElementById('path-' + p.from + '-' + p.to);

                            if (!sourceCell || !targetCell || !path) return;

                            sourceCell.addEventListener('mouseenter', () => {
                                sourceCell.classList.add('active-source');
                                targetCell.classList.add('active-target');
                                path.classList.add('highlighted');
                            });

                            sourceCell.addEventListener('mouseleave', () => {
                                sourceCell.classList.remove('active-source');
                                targetCell.classList.remove('active-target');
                                path.classList.remove('highlighted');
                            });
                        });
                    }

                    window.addEventListener('resize', () => {
                        drawArrows(currentPointers);
                    });
                    render();
                </script>
            </body>
            </html>
        `;
    }
}