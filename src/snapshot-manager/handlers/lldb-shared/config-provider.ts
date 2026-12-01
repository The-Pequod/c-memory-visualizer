import * as path from "node:path";
import * as vscode from "vscode";

export class LldbConfigProvider implements vscode.DebugConfigurationProvider
{
    
    private readonly moduleDirectoryPath: string;

    constructor(context: vscode.ExtensionContext)
    {
        this.moduleDirectoryPath = context.asAbsolutePath("src/snapshot-manager/handlers/lldb-shared/python");
    }

    resolveDebugConfiguration(folder: vscode.WorkspaceFolder | undefined, debugConfiguration: vscode.DebugConfiguration, token?: vscode.CancellationToken): vscode.ProviderResult<vscode.DebugConfiguration>
    {
        const heapSnapshotPath = path.join(this.moduleDirectoryPath, "heap_snapshot.py");
        
        debugConfiguration.preRunCommands = [
            ...(debugConfiguration.preRunCommands ?? []),
            `script import sys; sys.path.insert(0, ${JSON.stringify(this.moduleDirectoryPath)})`,
            `command script import "${heapSnapshotPath}"`,
            "script import global_static_snapshot, variable_snapshot"
        ];
        
        if (debugConfiguration.type === "lldb") {
            debugConfiguration.preRunCommands.push("settings set target.max-string-summary-length 4294967295");
        }
        else if (debugConfiguration.type === "lldb-dap") {
            debugConfiguration.preRunCommands.push(
                "command script add -f heap_snapshot.evaluate_expression eval-python"
            );
        }
        
        return debugConfiguration;
    }
}
