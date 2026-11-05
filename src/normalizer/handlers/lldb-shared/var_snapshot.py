import lldb
import json

#
def collect_variables(bounds, frame = None)->list:
    
    if frame is None:
        frame = lldb.frame
    variables = []

    for var in frame.GetVariables(True, True, True, True):
        snapshot = collect(var)
        address = var.GetLoadAddress()

        if bounds["stackLow"] <= address < bounds["stackHigh"]:
            snapshot["memoryRegion"] = "stack"
        elif bounds["dataLow"] <= address < bounds["dataHigh"]:
            snapshot["memoryRegion"] = "data"
        elif bounds["rdataLow"] <= address < bounds["rdataHigh"]:
            snapshot["memoryRegion"] = "rdata"
        elif bounds["bssLow"] <= address < bounds["bssHigh"]:
            snapshot["memoryRegion"] = "data"
        else:
            snapshot["memoryRegion"] = "unknown"

        snapshot["valueType"] = var.GetValueType()
        variables.append(snapshot)

    return variables

#
def collect(sb_value, is_array_element = False)->dict:
    snapshot = {}

    if not is_array_element:
        snapshot["name"] = sb_value.GetName()
        snapshot["type"] = sb_value.GetTypeName()
        snapshot["byteSize"] = sb_value.GetByteSize()

        address = sb_value.GetLoadAddress()
        if address != lldb.LLDB_INVALID_ADDRESS:
            snapshot["address"] = hex(address)
            
    snapshot["value"] = sb_value.GetValue()

    if sb_value.GetType().IsPointerType():
        snapshot["targetAddress"] = sb_value.GetValue()
        snapshot["targetValue"] = (
                sb_value.GetSummary()
                or sb_value.Dereference().GetValue()
                or sb_value.Dereference().GetSummary()
            )

    if sb_value.GetType().GetCanonicalType().GetTypeClass() == lldb.eTypeClassStruct:
        
        snapshot["members"] = []
        
        for member in sb_value:
            snapshot["members"].append(collect(member, False))

    if sb_value.GetType().IsArrayType():

        snapshot["elements"] = []

        for element in sb_value:
            snapshot["elements"].append(collect(element, True)) 

    return snapshot


# only use when lldb-dap 
def evaluate_expression(debugger, command, exe_ctx, result, internal_dict):
    evaluated_value = eval(command, internal_dict)
    result.AppendMessage(json.dumps(evaluated_value))