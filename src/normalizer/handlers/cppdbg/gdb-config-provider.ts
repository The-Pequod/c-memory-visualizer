import { debug } from "node:console";
import * as vscode from "vscode";

export class GdbConfigProvider implements vscode.DebugConfigurationProvider{
    
    private readonly moduleDirectoryPath: string;

    constructor(context: vscode.ExtensionContext){
        this.moduleDirectoryPath = context.asAbsolutePath("src/normalizer/handlers/cppdbg");
    }

    resolveDebugConfiguration(folder: vscode.WorkspaceFolder | undefined, debugConfiguration: vscode.DebugConfiguration, token?: vscode.CancellationToken): vscode.ProviderResult<vscode.DebugConfiguration> {
        
        const miMode = debugConfiguration.MIMode ?? "gdb";

        if(miMode !== "gdb")
            return debugConfiguration;

        debugConfiguration.setupCommands = [
            ...(debugConfiguration.setupCommands ?? []),
            {
                text:
                    `python import sys; sys.path.insert(0, ${JSON.stringify(this.moduleDirectoryPath)}); import heap_tracker; import var_snapshot`,
                ignoreFailures: false
            }
        ];
        
        return debugConfiguration;
    }
}