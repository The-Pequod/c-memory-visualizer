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
            const sectionExpr =
                    `import re; section = re.search(r"(0x[0-9a-fA-F]+)->(0x[0-9a-fA-F]+)", 
                    gdb.execute("maintenance info sections ${sectionName}", to_string=True))`;
            const AddrArgs = {
                expression: `-exec python ${sectionExpr}; print(int(section.group(1), 16) if section is not None else 0)`,
                frameId
            };

            //
            const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", AddrArgs);

            //
     
            const SizeArgs = {
                expression: `-exec python ${sectionExpr}; print(int(section.group(2), 16) - int(section.group(1), 16) if section is not None else 0)`,
                frameId
            };
                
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
                bssHigh = bssLow + BigInt(sizeResponse.result)
            }
        }
        return {dataLow, dataHigh, rdataLow, rdataHigh, bssLow, bssHigh};
    }


    // get stack section boundary address
    export async function getStackSectionBounds(session: DebugSession, helperExePath: string, frameId?: number, threadId?: number):Promise<{stackLow: bigint; stackHigh: bigint}>
    {    
    
        const PIDArgs = {
            expression: "-exec python print(gdb.selected_inferior().pid)",
            frameId
        };
           
        // get PID
        const pidResponse: DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", PIDArgs);
        const processId = Number(pidResponse.result);
        

        const SPArgs = {
            expression: '-exec python print(int(gdb.newest_frame().read_register("sp")))',
            frameId
        };
          
        // get rsp        
            const spResponse : DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", SPArgs);
        const stackPointer = spResponse.result;
        

        const { stdout } = await execFileAsync(helperExePath, [String(processId), stackPointer]);
        const [stackLow, stackHigh] = stdout.trim().split(/\r?\n/).map(address=> BigInt(`0x${address}`));
  
        return {stackLow, stackHigh};
    }