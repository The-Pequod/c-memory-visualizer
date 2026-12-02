import * as vscode from "vscode";
import { LldbConfigProvider } from "./snapshot-manager/handlers/lldb-shared/config-provider";
import { GdbConfigProvider } from "./snapshot-manager/handlers/cppdbg/config-provider";
import { DebugStopTracker } from "./debug-stop-tracker";
import { Webview } from "./webview/webview";

export function activate(context: vscode.ExtensionContext): void
{
    // Register providers that configure LLDB and GDB to load the Python modules used for snapshot collection.
    const lldb = new LldbConfigProvider(context);
    const gdb = new GdbConfigProvider(context);
    context.subscriptions.push(
        vscode.debug.registerDebugConfigurationProvider("lldb", lldb),
        vscode.debug.registerDebugConfigurationProvider("lldb-dap", lldb),
        vscode.debug.registerDebugConfigurationProvider("cppdbg", gdb)
    );

    let currentTracker: DebugStopTracker | undefined;
    // The constructor registers the Open View command.
    const webview = new Webview(context, () => currentTracker !== undefined, () => {
        currentTracker?.cancelSnapshot();
    });
    const helperExePath = context.asAbsolutePath("src/stack-query/windows-stack-query.exe");
    // Register a factory that creates a tracker for each supported debug session.
    context.subscriptions.push(vscode.debug.registerDebugAdapterTrackerFactory("*", {
        createDebugAdapterTracker(session): DebugStopTracker | undefined
        {
            if (isSupportedDebugSession(session)) {
                webview.loadWebviewHtml();
                currentTracker = new DebugStopTracker(session, helperExePath, webview);
                return currentTracker;
            }
        }
    }));

    context.subscriptions.push(
        vscode.debug.onDidTerminateDebugSession(session =>  // fires when a debug session has terminated.
        {
            if (isSupportedDebugSession(session)) {
                currentTracker?.cancelSnapshot();
                currentTracker = undefined;
                webview.deactivate();
            }
        })
    );
}

function isSupportedDebugSession(session: vscode.DebugSession): boolean
{
    return session.type === "lldb" || session.type === "lldb-dap"
        || (session.type === "cppdbg" && (session.configuration.MIMode ?? "gdb") === "gdb");
}
