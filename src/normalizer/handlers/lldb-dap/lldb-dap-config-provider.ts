import * as vscode from "vscode";

export class LldbDapConfigProvider implements vscode.DebugConfigurationProvider{
    
    private readonly heapTrackerPath: string;
    private readonly varSnapshotPath: string;

    constructor(context: vscode.ExtensionContext){
        this.heapTrackerPath = context.asAbsolutePath("src/normalizer/handlers/lldb-dap/heap_tracker.py");
        this.varSnapshotPath = context.asAbsolutePath("src/normalizer/handlers/lldb-dap/var_snapshot.py")

    }

    resolveDebugConfiguration(folder: vscode.WorkspaceFolder | undefined, debugConfiguration: vscode.DebugConfiguration, token?: vscode.CancellationToken): vscode.ProviderResult<vscode.DebugConfiguration> {
        
        debugConfiguration.preRunCommands = [
            ...(debugConfiguration.preRunCommands ?? []),
            "settings set target.max-string-summary-length 4294967295",
            `command script import "${this.heapTrackerPath.replace(/\\/g, "/")}"`,
            `command script import "${this.varSnapshotPath.replace(/\\/g, "/")}"`,
            `command script add -f var_snapshot.evaluate_expression eval-python`
        ];
        return debugConfiguration;
    }
}