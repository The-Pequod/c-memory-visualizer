import lldb

import heap_snapshot


def collect_frame_variables(frame):
    variables = []
    for value in frame.GetVariables(True, True, False, True):
        if value.GetLoadAddress() == lldb.LLDB_INVALID_ADDRESS:
            continue

        variable_snapshot = create_variable_snapshot(value)
        variables.append(variable_snapshot)
    return variables


def create_variable_snapshot(value):
    
    variable_snapshot = {
        "type": value.GetTypeName(),
        "byteSize": value.GetByteSize(),
        "value": value.GetValue(),
        "address": hex(value.GetLoadAddress()),
    }
    name = value.GetName()
    if name:    
        variable_snapshot["name"] = name

    value_type = value.GetType()
    canonical = value_type.GetCanonicalType()

    # Recursively build a snapshot for each struct member.
    if canonical.GetTypeClass() == lldb.eTypeClassStruct:
        variable_snapshot["members"] = []
        for member in value:
            member_snapshot = create_variable_snapshot(member)
            variable_snapshot["members"].append(member_snapshot)

    # Recursively build a snapshot for each array element.
    elif canonical.IsArrayType():
        variable_snapshot["elements"] = []
        for element in value:
            element_snapshot = create_variable_snapshot(element)
            del element_snapshot["name"]    
            variable_snapshot["elements"].append(element_snapshot)

    if value_type.IsPointerType():
        variable_snapshot["targetAddress"] = variable_snapshot["value"]
        target_address = int(variable_snapshot["targetAddress"], 16)

        # Mark pointers to char for the read-only string preview.
        pointee_type = value_type.GetPointeeType()
        unqualified_pointee_type = pointee_type.GetCanonicalType().GetUnqualifiedType()
        char_type = unqualified_pointee_type.GetBasicType(lldb.eBasicTypeChar)
        if unqualified_pointee_type == char_type:
            variable_snapshot["isCharPointer"] = True

        # Find the heap block containing the target address and interpret it using the pointee type.
        for block in heap_snapshot.heap_blocks:
            block_start_address = int(block["address"], 16)
            if not (block_start_address <= target_address < block_start_address + block["byteSize"]):
                continue
            if "valueSnapshots" in block or unqualified_pointee_type.GetBasicType() == lldb.eBasicTypeVoid:
                break

            pointee_type_size = pointee_type.GetByteSize()
            if pointee_type_size == 0:  # Avoid division by zero when calculating the element count.
                break
            
            block["valueSnapshots"] = []
            target = value.GetTarget()
            element_count = block["byteSize"] // pointee_type_size
            for index in range(element_count):
                element_address = target.ResolveLoadAddress(block_start_address + index * pointee_type_size)
                element = target.CreateValueFromAddress("element", element_address, pointee_type)   # Represent the heap element as a value of the pointee type.
                element_snapshot = create_variable_snapshot(element)    # Recursively build a snapshot for this heap element.
                del element_snapshot["name"]
                block["valueSnapshots"].append(element_snapshot)
            break

    return variable_snapshot