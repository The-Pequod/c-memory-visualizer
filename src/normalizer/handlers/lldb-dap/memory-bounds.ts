import { DebugSession } from "vscode";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

    // get .rdata & .data section boundary address
    export async function getDataSectionBounds(session: DebugSession): Promise<{
        dataLow: bigint;
        dataHigh: bigint;
        rdataLow: bigint;
        rdataHigh: bigint;
    }>
    {
        let dataLow!: bigint;
        let dataHigh!: bigint;
        let rdataLow!: bigint;
        let rdataHigh!: bigint;

        for (const sectionName of [".data", ".rdata"]) {

            const targetExpression = "lldb.debugger.GetSelectedTarget()";
            const sectionExpression =
                `${targetExpression}.FindModule(${targetExpression}.GetExecutable()).FindSection("${sectionName}")`;

            const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `eval-python ${sectionExpression}.GetLoadAddress(${targetExpression})`,
                });

            const sizeResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `eval-python ${sectionExpression}.GetByteSize()`,
                });
            
            if(sectionName === ".data"){
                dataLow = BigInt(addressResponse.result);
                dataHigh = dataLow + BigInt(sizeResponse.result);
            }
            else{
                rdataLow = BigInt(addressResponse.result);
                rdataHigh = rdataLow + BigInt(sizeResponse.result);
            }
        }
        return {dataLow, dataHigh, rdataLow, rdataHigh};
    }


    // get stack section boundary address
    export async function getStackSectionBounds(session: DebugSession, threadId: number, helperExePath: string):Promise<{stackLow: bigint; stackHigh: bigint}>
    {    
        
        // get PID
        const pidResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "`eval-python lldb.debugger.GetSelectedTarget().GetProcess().GetProcessID()",
        });
        const processId = Number(pidResponse.result);
        
        // get rsp
        const frameExpression =
            `lldb.debugger.GetSelectedTarget().GetProcess().GetThreadByID(${threadId}).GetFrameAtIndex(0)`;
        
            const spResponse : DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "`eval-python " + `${frameExpression}.GetSP()`
        });
        const stackPointer = spResponse.result;
        
        const { stdout } = await execFileAsync(helperExePath, [String(processId), stackPointer]);
        const [stackLow, stackHigh] = stdout.trim().split(/\r?\n/).map(address=> BigInt(`0x${address}`));
  
        return {stackLow, stackHigh};
    }