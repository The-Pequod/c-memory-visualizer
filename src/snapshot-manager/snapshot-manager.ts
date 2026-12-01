import type { DebugSession } from "vscode";
import type { Webview } from "../webview/webview";
import type { MemorySnapshot } from "./snapshot-interfaces";
import { GdbSnapshotHandler } from "./handlers/cppdbg/snapshot-handler";
import { LldbSnapshotHandler } from "./handlers/lldb-shared/snapshot-handler";

export class SnapshotManager
{
    private readonly handler: GdbSnapshotHandler | LldbSnapshotHandler;
    private stopController: AbortController | undefined;

    constructor(session: DebugSession, helperExePath: string, private readonly webview: Webview)
    {
        this.handler = session.type === "cppdbg"
            ? new GdbSnapshotHandler(session, helperExePath)
            : new LldbSnapshotHandler(session, helperExePath);
    }

    async dispatchSnapshotCollection(stoppedThreadId: number): Promise<void>
    {
        // Cancel any collection still pending from the previous stop.
        // Debug Console commands can resume execution via evaluate and bypass the tracker's early cancellation.
        this.cancelSnapshot(); 
        
        this.stopController = new AbortController();
        const signal = this.stopController.signal;

        let memorySnapshot: MemorySnapshot | undefined;
        try {
            memorySnapshot = await this.handler.collectMemorySnapshot(stoppedThreadId, signal);
        }
        catch (error) {
            if (!signal.aborted) {
                console.error("[Snapshot] Failed to collect the current stop", error);
            }
            return;
        }

        if (memorySnapshot && !signal.aborted) {
            try {
                await this.webview.sendSnapshot(memorySnapshot);
            }
            catch (error) {
                console.error("[Snapshot] Failed to send the snapshot to the webview", error);
            }
        }
    }

    cancelSnapshot(): void
    {
        if (this.stopController) {
            this.stopController.abort();
            this.stopController = undefined;
            this.webview.clearPendingSnapshot();
        }
    }
}
