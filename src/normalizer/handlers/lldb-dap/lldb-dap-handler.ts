import { DebugSession } from "vscode";
import { DAPPacketHandler } from "../handler-interface";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { MemorySnapshot, ThreadSnapshot, FrameSnapshot, VariableSnapshot } from "../../memory-snapshot";
import { getDataSectionBounds, getStackSectionBounds } from "./memory-bounds"
import { createHeapSnapshots } from "./heap-snapshot"
/**
 * lldb-dap 전용 DAP packet handler
 */

export class LldbDapPacketHandler implements DAPPacketHandler{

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
        
        // get .rdata & .data section boundary address
        // for now, no cache 
        const {dataLow, dataHigh, rdataLow, rdataHigh} = 
            await getDataSectionBounds(this.session);
        
        // get stack section boundary address
        // for now, no cache
        const {stackLow, stackHigh} = await getStackSectionBounds(this.session, rawPacket.body.threadId, this.helperExePath);

        const bounds = {
            stackLow,
            stackHigh,
            dataLow,
            dataHigh,
            rdataLow,
            rdataHigh
        };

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
            threadSnapshot.frames.push(frameSnapshot);

            const frameIndex = stackTraceBody.stackFrames.indexOf(frame);

            const variableResponse: DebugProtocol.EvaluateResponse["body"] =
                await this.session.customRequest("evaluate", {
                    expression: "`eval-python " + `var_snapshot.collect_variables({
                        "stackLow": ${bounds.stackLow},
                        "stackHigh": ${bounds.stackHigh},
                        "dataLow": ${bounds.dataLow},
                        "dataHigh": ${bounds.dataHigh},
                        "rdataLow": ${bounds.rdataLow},
                        "rdataHigh": ${bounds.rdataHigh}}, 
                        ${frameIndex},
                        ${rawPacket.body.threadId}
                    )`
            });

            const variables = JSON.parse(variableResponse.result);
                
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
        snapshot.heapBlockSnapshots = await createHeapSnapshots(this.session);
        return snapshot;
    }
}

