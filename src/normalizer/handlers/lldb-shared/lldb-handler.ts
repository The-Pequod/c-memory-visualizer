import { DebugSession } from "vscode";
import { DAPPacketHandler } from "../handler-interface";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { MemorySnapshot, ThreadSnapshot, FrameSnapshot, VariableSnapshot } from "../../memory-snapshot";
import { getDataSectionBounds, getStackSectionBounds } from "../lldb-shared/memory-bounds"
import { createHeapSnapshots } from "../lldb-shared/heap-snapshot"

/**
 * lldb 전용 DAP packet handler
 */
export class LldbPacketHandler implements DAPPacketHandler{

    private readonly session: DebugSession;
    private readonly helperExePath: string;

    constructor(session: DebugSession, helperExePath: string){
        this.session = session;
        this.helperExePath = helperExePath;
    }

    public async collectSnapshot(rawPacket: any): Promise<MemorySnapshot> {
        
        // create MemorySnapshot
        const snapshot: MemorySnapshot = {
            threads: [{
                threadId: rawPacket.body.threadId,
                frames: [],
            }],
            statics: {variables: []},
            globals: {variables: []},
            heapBlockSnapshots: []
        };
        // only single thread
        const threadSnapshot: ThreadSnapshot = snapshot.threads[0];

        // get frames
        const stackTraceArgs: DebugProtocol.StackTraceArguments = {
            threadId: rawPacket.body.threadId,
            startFrame: 0
        };
        const stackTraceBody: DebugProtocol.StackTraceResponse["body"] = 
            await this.session.customRequest("stackTrace", stackTraceArgs);
        
        //  
        const topFrameId: number = stackTraceBody.stackFrames[0].id;
        
        // get .rdata & .data section boundary address
        // for now, no cache 
        const {dataLow, dataHigh, rdataLow, rdataHigh, bssLow, bssHigh} = 
            await getDataSectionBounds(this.session, topFrameId);
        
        // get stack section boundary address
        // for now, no cache
        const {stackLow, stackHigh} = await getStackSectionBounds(this.session, this.helperExePath, topFrameId, rawPacket.body.threadId);

        const bounds = {
            stackLow,
            stackHigh,
            dataLow,
            dataHigh,
            rdataLow,
            rdataHigh,
            bssLow,
            bssHigh
        };
        

        // each frame
        for(const frame of stackTraceBody.stackFrames){
           if(
            // CodeLLDB
            frame.source?.origin === "disassembly" ||
            // LLDB DAP
            frame.source?.presentationHint === "deemphasize"
           ) continue;

            //
            const frameSnapshot: FrameSnapshot = {
                frameId: frame.id,
                name: frame.name,
                variables: []
            };
            threadSnapshot.frames.push(frameSnapshot);

            const frameIndex = stackTraceBody.stackFrames.indexOf(frame);
            const frameArgument = this.session.type === "lldb"
                ? ""
                : `lldb.debugger.GetSelectedTarget().GetProcess()
                    .GetThreadByID(${rawPacket.body.threadId})
                    .GetFrameAtIndex(${frameIndex})`;
            
            const collectExpression = `var_snapshot.collect_variables({
                "stackLow": ${bounds.stackLow},
                "stackHigh": ${bounds.stackHigh},
                "dataLow": ${bounds.dataLow},
                "dataHigh": ${bounds.dataHigh},
                "rdataLow": ${bounds.rdataLow},
                "rdataHigh": ${bounds.rdataHigh},
                "bssLow": ${bounds.bssLow},
                "bssHigh": ${bounds.bssHigh}
            },${frameArgument})`;

            const variableArgs = this.session.type === "lldb"
                ? {
                    expression: `/py __import__('json').dumps(${collectExpression})`,
                    frameId: frame.id
                }
                : {expression: "`eval-python " + collectExpression};

            const variableResponse: DebugProtocol.EvaluateResponse["body"] =
                await this.session.customRequest("evaluate", variableArgs);
                
                const variables = this.session.type === "lldb"
                ? JSON.parse(JSON.parse(variableResponse.result))
                : JSON.parse(variableResponse.result);
            
            for(const variable of variables){
            
                const variableSnapshot: VariableSnapshot = {
                    name: variable.name,
                    type: variable.type,
                    byteSize: variable.byteSize,
                    value: variable.value,
                    address: variable.address,
                    targetAddress: variable.targetAddress,
                    targetValue: variable.targetValue,
                    memoryRegion: variable.memoryRegion,
                    members: variable.members,
                    elements: variable.elements
                }

                // push variableSnapshot into memorySnapshot
                //
                if(variable.valueType === 3 || variable.valueType === 4){
                    frameSnapshot.variables.push(variableSnapshot);
                }
                else if(variable.valueType === 1 || variable.valueType === 2){
                    const variables = variable.valueType === 2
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
        snapshot.heapBlockSnapshots = await createHeapSnapshots(this.session, topFrameId);
        return snapshot;
    }
}