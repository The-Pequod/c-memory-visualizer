import { DebugSession } from "vscode";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

    // get .rdata & .data section boundary address
    export async function getDataSectionBounds(session: DebugSession, frameId?: number): Promise<{
        dataLow: bigint;
        dataHigh: bigint;
        rdataLow: bigint;
        rdataHigh: bigint;
        bssLow: bigint;
        bssHigh: bigint;
    }>
    {
        let dataLow!: bigint;
        let dataHigh!: bigint;
        let rdataLow!: bigint;
        let rdataHigh!: bigint;
        let bssLow!: bigint;
        let bssHigh!: bigint;

        for (const sectionName of [".data", ".rdata", ".bss"]) {

            //
            const lldbSectionExpression =  `lldb.target.FindModule(lldb.target.GetExecutable()).FindSection("${sectionName}")`;
            const lldbDapTargetExpression = "lldb.debugger.GetSelectedTarget()";
            const lldbDapSectionExpression = `${lldbDapTargetExpression}.FindModule(${lldbDapTargetExpression}.GetExecutable()).FindSection("${sectionName}")`;

            //
            const lldbAddrExpr = `/py ${lldbSectionExpression}.GetLoadAddress(lldb.target)`;
            const lldbDapAddrExpr = `eval-python ${lldbDapSectionExpression}.GetLoadAddress(${lldbDapTargetExpression})`;
            const AddrArgs = session.type === "lldb"
                ? { expression: lldbAddrExpr, frameId}
                : { expression: lldbDapAddrExpr};

            //
            const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", AddrArgs);

            //
            const lldbSizeArgs = `/py ${lldbSectionExpression}.GetByteSize()`;
            const lldbDapSizeArgs = `eval-python ${lldbDapSectionExpression}.GetByteSize()`;
            const SizeArgs = session.type === "lldb"
                ? {expression: lldbSizeArgs, frameId}
                : { expression: lldbDapSizeArgs};

            //
            const sizeResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", SizeArgs);
            
            if(sectionName === ".data"){
                dataLow = BigInt(addressResponse.result);
                dataHigh = dataLow + BigInt(sizeResponse.result);
            }
            else if(sectionName === ".rdata"){
                rdataLow = BigInt(addressResponse.result);
                rdataHigh = rdataLow + BigInt(sizeResponse.result);
            }
            else{
                bssLow = BigInt(addressResponse.result);
                bssHigh = bssLow + BigInt(sizeResponse.result);
            }
        }
        return {dataLow, dataHigh, rdataLow, rdataHigh, bssLow, bssHigh};
    }


    // get stack section boundary address
    export async function getStackSectionBounds(session: DebugSession, helperExePath: string, frameId?: number, threadId?: number):Promise<{stackLow: bigint; stackHigh: bigint}>
    {    
        const lldbPIDExpr = "/py lldb.process.GetProcessID()"
        const lldbDapPIDExpr = `eval-python lldb.debugger.GetSelectedTarget().GetProcess().GetProcessID()`
        const PIDArgs = session.type === "lldb"
            ? { expression: lldbPIDExpr, frameId}
            : { expression: lldbDapPIDExpr}

        // get PID
        const pidResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", PIDArgs);
        const processId = Number(pidResponse.result);
        

        const lldbSPExpr = "/py lldb.frame.GetSP()"
        const lldbDapSPExpr = `eval-python lldb.debugger.GetSelectedTarget().GetProcess().GetThreadByID(${threadId}).GetFrameAtIndex(0).GetSP()`
        const SPArgs = session.type === "lldb"
            ? { expression: lldbSPExpr, frameId}
            : { expression: lldbDapSPExpr}

        // get rsp        
            const spResponse : DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", SPArgs);
        const stackPointer = spResponse.result;
        

        const { stdout } = await execFileAsync(helperExePath, [String(processId), stackPointer]);
        const [stackLow, stackHigh] = stdout.trim().split(/\r?\n/).map(address=> BigInt(`0x${address}`));
  
        return {stackLow, stackHigh};
    }