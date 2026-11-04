import gdb

#
def collect_variables(bounds, frame)->list:
    
    variables = []

    block = frame.block()

    while block is not None:
        for symbol in block:
            if not (symbol.is_variable or symbol.is_argument):
                continue

            var = symbol.value(frame)
            snapshot = collect(var, False, symbol.name)

            #
            address = int(var.address) if var.address is not None else None
            
            if address is None:
                snapshot["memoryRegion"] = "unknown"

            elif bounds["stackLow"] <= address < bounds["stackHigh"]:
                snapshot["memoryRegion"] = "stack"
            elif bounds["dataLow"] <= address < bounds["dataHigh"]:
                snapshot["memoryRegion"] = "data"
            elif bounds["rdataLow"] <= address < bounds["rdataHigh"]:
                snapshot["memoryRegion"] = "rdata"
            elif bounds["bssLow"] <= address < bounds["bssHigh"]:
                snapshot["memoryRegion"] = "data"
            else:
                snapshot["memoryRegion"] = "unknown"

            #
            if symbol.is_argument:
                value_type = 3
            elif  block.is_global:
                value_type = 1
            elif symbol.addr_class == gdb.SYMBOL_LOC_STATIC:
                value_type = 2
            else:
                value_type = 4

            snapshot["valueType"] = value_type

            variables.append(snapshot)
        
        block = block.superblock

    return variables

#
def collect(gdb_value, is_array_element = False, name=None)->dict:
    snapshot = {}
    gdb_type = gdb_value.type.strip_typedefs()

    if not is_array_element:
        snapshot["name"] = name
        snapshot["type"] = str(gdb_value.type)
        snapshot["byteSize"] = gdb_value.type.sizeof
        snapshot["address"] = (
            hex(int(gdb_value.address))
            if gdb_value.address is not None
            else None
        )
    
    #
    if gdb_type.code == gdb.TYPE_CODE_STRUCT:
        snapshot["value"] = None
        snapshot["members"] = []
        
        for field in gdb_type.fields():
            member = gdb_value[field]
            snapshot["members"].append(collect(member, False, field.name))

    #
    elif gdb_type.code == gdb.TYPE_CODE_ARRAY:
        snapshot["value"] = None
        snapshot["elements"] = []

        low, high = gdb_type.range()

        for index in range(low, high+1):
            element = gdb_value[index]
            snapshot["elements"].append(collect(element, True))
 
    #
    elif gdb_type.code == gdb.TYPE_CODE_PTR:
        target_address = int(gdb_value)

        snapshot["value"] = hex(target_address)
        snapshot["targetAddress"] = hex(target_address)
        snapshot["targetValue"] = None

        pointee_type = gdb_type.target().strip_typedefs().unqualified()

        if target_address != 0 and pointee_type.code not in(
            gdb.TYPE_CODE_VOID, gdb.TYPE_CODE_FUNC
        ):
            try:
                if pointee_type == gdb.lookup_type("char"):
                    snapshot["targetValue"] = gdb_value.string()
                else:
                    snapshot["targetValue"] = str(gdb_value.dereference())

            except(gdb.error, UnicodeError):
                snapshot["targetValue"] = None

    #
    else:
        snapshot["value"] = str(gdb_value)


    return snapshot
