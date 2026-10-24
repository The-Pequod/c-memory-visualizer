import * as vscode from "vscode";

export class lldbHeapTrackerProvider implements vscode.DebugConfigurationProvider{
    
    private readonly heapTrackerPath: string;

    constructor(context: vscode.ExtensionContext){
        this.heapTrackerPath = context.asAbsolutePath("src/normalizer/handlers/lldb/heap_tracker.py");
    }

    resolveDebugConfiguration(folder: vscode.WorkspaceFolder | undefined, debugConfiguration: vscode.DebugConfiguration, token?: vscode.CancellationToken): vscode.ProviderResult<vscode.DebugConfiguration> {
        
        debugConfiguration.preRunCommands = [
            ...(debugConfiguration.preRunCommands ?? []),
            "settings set target.max-string-summary-length 4294967295",
            `command script import "${this.heapTrackerPath.replace(/\\/g, "/")}"`
        ];
        return debugConfiguration;
    }
}