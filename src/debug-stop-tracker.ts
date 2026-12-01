import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugAdapterTracker, DebugSession } from "vscode";
import { SnapshotManager } from "./snapshot-manager/snapshot-manager";
import type { Webview } from "./webview/webview";

export class DebugStopTracker implements DebugAdapterTracker
{
    private readonly resumeCommands = new Set(["continue", "next", "stepIn", "stepOut", "restart"]);  // Commands that resume or restart execution.
    private readonly snapshotManager: SnapshotManager;

    constructor(session: DebugSession, helperExePath: string, private readonly webview: Webview)
    {
        this.snapshotManager = new SnapshotManager(session, helperExePath, webview);
    }

    onWillReceiveMessage(message: DebugProtocol.Request): void
    {
        if (message.type !== "request") {
            return;
        }
        const { command } = message;    //  const command = message.command;
        // Cancel collection on requests that change execution or end the debug session.
        if (this.resumeCommands.has(command) || command === "disconnect" || command === "terminate") {
            this.cancelSnapshot();
        }
    }

    onDidSendMessage(message: DebugProtocol.Event | DebugProtocol.Response): void
    {
        if (message.type === "event" && (message as DebugProtocol.Event).event === "stopped") {
            const { threadId } = (message as DebugProtocol.StoppedEvent).body;
            if (typeof threadId === "number" && this.webview.isActive()) {
                this.snapshotManager.dispatchSnapshotCollection(threadId);  // Request a snapshot for the thread that stopped.
            }
        }
    }

    cancelSnapshot(): void
    {
        this.snapshotManager.cancelSnapshot();
    }
}
