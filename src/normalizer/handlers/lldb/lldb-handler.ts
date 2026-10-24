import { DebugSession } from "vscode";
import { DAPPacketHandler } from "../handler-interface";
import type { DebugProtocol } from "@vscode/debugprotocol";
import { MemorySnapshot, ThreadSnapshot, FrameSnapshot, VariableSnapshot } from "../../memory-snapshot";
import { getDataSectionBounds, getStackSectionBounds } from "./memory-bounds"
import { createHeapSnapshots } from "./heap-snapshot"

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

    public async normalize(rawPacket: any): Promise<void> {
        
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
        const {dataLow, dataHigh, rdataLow, rdataHigh} = 
            await getDataSectionBounds(this.session, topFrameId);
        
        // get stack section boundary address
        // for now, no cache
        const {stackLow, stackHigh} = await getStackSectionBounds(this.session, topFrameId, this.helperExePath);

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

            const variableResponse: DebugProtocol.EvaluateResponse["body"] =
                await this.session.customRequest("evaluate", {
                    expression: `/py __import__('json').dumps(
                        (lambda func: [
                            {
                                **func(func, v, False),
                                "memoryRegion": (
                                    "stack"
                                    if ${bounds.stackLow} <= v.GetLoadAddress() < ${bounds.stackHigh}
                                    else "data"
                                    if ${bounds.dataLow} <= v.GetLoadAddress() < ${bounds.dataHigh}
                                    else "rdata"
                                    if ${bounds.rdataLow} <= v.GetLoadAddress() < ${bounds.rdataHigh}
                                    else "unknown"
                                )
                            }
                            for v in lldb.frame.GetVariables(True, True, True, True)
                        ])(
                            lambda collect, sb_value, is_array_element: {
                                **(
                                    {
                                        "name": sb_value.GetName(),
                                        "type": sb_value.GetTypeName(),
                                        "byteSize": sb_value.GetByteSize(),
                                        "address": hex(sb_value.GetLoadAddress()),
                                        "valueType": sb_value.GetValueType(),
                                    }
                                    if not is_array_element
                                    else {}      
                                ),
                                "value": sb_value.GetValue(),
                                **(
                                    {
                                        "targetAddress": sb_value.GetValue(),
                                        "targetValue": (
                                            sb_value.GetSummary()
                                            or sb_value.Dereference().GetValue()
                                            or sb_value.Dereference().GetSummary()
                                        )
                                    }
                                    if sb_value.GetType().IsPointerType()
                                    else {}
                                ),
                                **(
                                    {
                                        "members": [
                                            collect(collect, member, False)
                                            for member in sb_value
                                        ]
                                    }
                                    if sb_value.GetType().GetCanonicalType().GetTypeClass() == lldb.eTypeClassStruct
                                    else {}
                                ),
                                **(  
                                    {
                                        "elements": [
                                            collect(collect, element, True)
                                            for element in sb_value
                                        ]
                                    }
                                    if sb_value.GetType().IsArrayType()
                                    else {}    
                                )
                            }
                        )
                    )`,
                    frameId: frame.id
                });

            const variables = JSON.parse(JSON.parse(variableResponse.result));
                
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
        console.log(JSON.stringify(snapshot, null, 2));
    }
}


