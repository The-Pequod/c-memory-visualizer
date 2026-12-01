import * as vscode from "vscode";

export class GdbConfigProvider implements vscode.DebugConfigurationProvider
{
    
    private readonly moduleDirectoryPath: string;

    constructor(context: vscode.ExtensionContext)
    {
        this.moduleDirectoryPath = context.asAbsolutePath("src/snapshot-manager/handlers/cppdbg/python");
    }

    resolveDebugConfiguration(folder: vscode.WorkspaceFolder | undefined, debugConfiguration: vscode.DebugConfiguration, token?: vscode.CancellationToken): vscode.ProviderResult<vscode.DebugConfiguration>
    {
        
        const miMode = debugConfiguration.MIMode ?? "gdb";

        if (miMode !== "gdb") {
            return debugConfiguration;
        }

        debugConfiguration.setupCommands = [
            ...(debugConfiguration.setupCommands ?? []),
            { text: "set charset UTF-8", ignoreFailures: false },
            {
                text:
                    `python import sys; sys.path.insert(0, ${JSON.stringify(this.moduleDirectoryPath)}); import heap_snapshot, global_static_snapshot, variable_snapshot`,
                ignoreFailures: false
            }
        ];
        
        return debugConfiguration;
    }
}
