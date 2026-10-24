import { DebugSession } from "vscode";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

    // get .rdata & .data section boundary address
    export async function getDataSectionBounds(session: DebugSession, frameId: number): Promise<{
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
            const sectionExpression =
                `lldb.target.FindModule(lldb.target.GetExecutable()).FindSection("${sectionName}")`;

            const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `/py ${sectionExpression}.GetLoadAddress(lldb.target)`,
                    frameId: frameId
                });

            const sizeResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `/py ${sectionExpression}.GetByteSize()`,
                    frameId: frameId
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
    export async function getStackSectionBounds(session: DebugSession, frameId: number, helperExePath: string):Promise<{stackLow: bigint; stackHigh: bigint}>
    {    
        // get PID
        const pidResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "/py lldb.process.GetProcessID()",
                frameId: frameId
        });
        const processId = Number(pidResponse.result);
        
        // get rsp
        const spResponse : DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "/py lldb.frame.GetSP()",
                frameId: frameId
        });
        const stackPointer = spResponse.result;
        
        const { stdout } = await execFileAsync(helperExePath, [String(processId), stackPointer]);
        const [stackLow, stackHigh] = stdout.trim().split(/\r?\n/).map(address=> BigInt(`0x${address}`));
  
        return {stackLow, stackHigh};
    }