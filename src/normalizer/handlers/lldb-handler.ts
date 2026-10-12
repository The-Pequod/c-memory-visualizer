
import { DebugSession } from "vscode";
import { DAPPacketHandler } from "./handler-interface";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { MemorySnapshot, ThreadSnapshot, FrameSnapshot, VariableSnapshot } from "../memory-snapshot";

import { execFile } from "node:child_process";
import { promisify } from "node:util";

//
const execFileAsync = promisify(execFile);

/**
 * lldb 전용 DAP packet handler
 */
export class LldbPacketHandler implements DAPPacketHandler{

    //
    constructor(private readonly helperExePath: string){}

    public async normalize(rawPacket: any, session: DebugSession): Promise<void> {
        
        //
        const snapshot: MemorySnapshot = {
            threads: [{
                threadId: rawPacket.body.threadId,
                frames: [],
            }],
            statics: {variables: []},
            globals: {variables: []},
            heapBlocks: []
        };

        //
        const threadSnapshot: ThreadSnapshot = snapshot.threads[0];

        // get frames
        const stackTraceArgs: DebugProtocol.StackTraceArguments = {
            threadId: rawPacket.body.threadId,
            startFrame: 0
        };
        const stackTraceBody: DebugProtocol.StackTraceResponse["body"] = 
            await session.customRequest("stackTrace", stackTraceArgs);
        
        //
        let dataLow: bigint | undefined;
        let dataHigh: bigint | undefined;
        let rdataLow: bigint | undefined;
        let rdataHigh: bigint | undefined;

        for (const sectionName of [".data", ".rdata"]) {
            const sectionExpression =
                `lldb.target.FindModule(lldb.target.GetExecutable()).FindSection("${sectionName}")`;

            const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `/py ${sectionExpression}.GetLoadAddress(lldb.target)`,
                    frameId: stackTraceBody.stackFrames[0].id
                });

            const sizeResponse: DebugProtocol.EvaluateResponse["body"] =
                await session.customRequest("evaluate", {
                    expression: `/py ${sectionExpression}.GetByteSize()`,
                    frameId: stackTraceBody.stackFrames[0].id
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
        
        // get PID
        const pidResponse: DebugProtocol.EvaluateResponse["body"] = 
        await session.customRequest("evaluate", {
            expression: "/py lldb.process.GetProcessID()",
            frameId: stackTraceBody.stackFrames[0].id
        });
        const processId = Number(pidResponse.result);
        
        // get rsp
        const spResponse : DebugProtocol.EvaluateResponse["body"] = 
            await session.customRequest("evaluate", {
                expression: "/py lldb.frame.GetSP()",
                frameId: stackTraceBody.stackFrames[0].id
            });
        const stackPointer = spResponse.result;
        
        // 
        const { stdout } = await execFileAsync(this.helperExePath, [String(processId), stackPointer]);
        const [stackLow, stackHigh] = stdout.trim().split(/\r?\n/);
        
        // each frame
        for(const frame of stackTraceBody.stackFrames){
            if(frame.source?.name?.startsWith("@")){
                continue;
            } 

            //
            const frameSnapshot: FrameSnapshot = {
                frameId: frame.id,
                name: frame.name,
                variables: []
            };

            //
            threadSnapshot.frames.push(frameSnapshot);

            // get scopes
            const scopeArgs: DebugProtocol.ScopesArguments = {
                frameId: frame.id
            };
            const scopeBody: DebugProtocol.ScopesResponse["body"] = 
                await session.customRequest("scopes", scopeArgs);
            

            // each scope
            for(const scope of scopeBody.scopes){
                if(scope.name === "Registers"){
                    continue;
                } 

                // get variables
                const variableArgs: DebugProtocol.VariablesArguments = {
                    variablesReference: scope.variablesReference
                };
                const variableBody: DebugProtocol.VariablesResponse["body"] =
                    await session.customRequest("variables", variableArgs);
                
                // each variable
                for(const variable of variableBody.variables){
                    
                    // get ByteSize
                    const ByteSizeResponse: DebugProtocol.EvaluateResponse["body"] =
                    await session.customRequest("evaluate", {
                        expression: `/py codelldb.unwrap($${variable.name}).size`,
                        frameId: frame.id
                    });
                    const byteSize: number = Number(ByteSizeResponse.result);

                    // get isPointer
                    const PointerTypeResponse: DebugProtocol.EvaluateResponse["body"] =
                    await session.customRequest("evaluate", {
                        expression: `/py codelldb.unwrap($${variable.name}).type.IsPointerType()`,
                        frameId: frame.id
                    });
                    const isPointer: boolean = PointerTypeResponse.result === "true";
                    
                    // get Address
                    let memoryAddress: string | undefined;
                    let targetAddress: string | undefined = undefined;

                    let variableValue: string | undefined = variable.value;
                    let targetValue : string | undefined = undefined;
                    if(!isPointer){
                        memoryAddress = variable.memoryReference;
                    }
                    else{
                        variableValue = variable.memoryReference;
                        targetValue = variable.value;

                        const addressResponse: DebugProtocol.EvaluateResponse["body"] =
                        await session.customRequest("evaluate", {
                            expression: `/py hex(codelldb.unwrap($${variable.name}).load_addr)`,
                            frameId: frame.id
                        });
                        memoryAddress = addressResponse.result.slice(1, -1);
                        targetAddress = variable.memoryReference;
                    }

                    //
                    let memoryRegion: "stack" | "data" | "rdata" | "unknown" = "unknown";
                    if(memoryAddress !== undefined){
                        const addressValue = BigInt(memoryAddress);
                        const stackLowValue = BigInt("0x" + stackLow);
                        const stackHighValue = BigInt("0x" + stackHigh);

                        if(addressValue >= stackLowValue && addressValue < stackHighValue){
                            memoryRegion = "stack";
                        }
                        else if(
                            dataLow !== undefined && dataHigh !== undefined && 
                            addressValue >= dataLow && addressValue < dataHigh
                        ){
                            memoryRegion = "data";
                        }
                        else if(
                            rdataLow !== undefined && rdataHigh !== undefined &&
                            addressValue >= rdataLow && addressValue < rdataHigh
                        ){
                            memoryRegion = "rdata";
                        }
                    }

                    //
                    const variableSnapshot: VariableSnapshot = {
                        scopeName: scope.name,
                        name: variable.name,
                        type: variable.type,
                        byteSize: byteSize,
                        value: variableValue,
                        address: memoryAddress,
                        targetAddress: targetAddress,
                        targetValue: targetValue,
                        memoryRegion: memoryRegion
                    };

                    if(scope.name === "Local"){
                        frameSnapshot.variables.push(variableSnapshot);
                    }
                    //
                    else if(scope.name === "Static" || scope.name === "Global"){
                        const variables = scope.name === "Static"
                            ? snapshot.statics.variables
                            : snapshot.globals.variables;
                        
                        const address = variableSnapshot.address;

                        const exists = address !== undefined && variables.some(existing =>{
                            
                            if(existing.address === undefined){
                                return false;
                            } 
                            return BigInt(existing.address) === BigInt(address);
                        });

                        if(!exists){
                            variables.push(variableSnapshot);
                        }
                    }
                }
            }
        }
        console.log(JSON.stringify(snapshot, null, 2));
        return;
    }
}