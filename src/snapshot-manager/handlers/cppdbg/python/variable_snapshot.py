import gdb

import heap_snapshot


def collect_frame_variables(frame):
    variables = []
    try:
        block = frame.block()
    except RuntimeError:
        return variables
    while block is not None and not (block.is_global or block.is_static):
        for symbol in block:
            if not (symbol.is_variable or symbol.is_argument):
                continue
            if symbol.addr_class == gdb.SYMBOL_LOC_STATIC:
                continue
            value = symbol.value(frame)
            if value.address is None:
                continue

            variable_snapshot = create_variable_snapshot(value, symbol.name)
            variables.append(variable_snapshot)
        block = block.superblock
    return variables


def create_variable_snapshot(value, name=None, address=None):
    if address is None:
        address = int(value.address)
    value_type = value.type
    variable_snapshot = {
        "type": str(value_type),
        "byteSize": value_type.sizeof,
        "value": None,
        "address": hex(address),
    }
    if name:
        variable_snapshot["name"] = name
    if value.is_optimized_out:
        return variable_snapshot

    canonical = value_type.strip_typedefs()

    if canonical.code == gdb.TYPE_CODE_STRUCT:
        variable_snapshot["members"] = []
        for field in canonical.fields():
            if field.bitsize and not field.name:
                continue
            member_address = address + field.bitpos // 8
            member_snapshot = create_variable_snapshot(value[field], field.name, member_address)
            if field.bitsize:
                member_snapshot["byteSize"] = (field.bitpos % 8 + field.bitsize + 7) // 8
            variable_snapshot["members"].append(member_snapshot)

    elif canonical.code == gdb.TYPE_CODE_ARRAY:
        variable_snapshot["elements"] = []
        if variable_snapshot["byteSize"]:
            low, high = canonical.range()
            for index in range(low, high + 1):
                element_snapshot = create_variable_snapshot(value[index])
                variable_snapshot["elements"].append(element_snapshot)

    elif canonical.code == gdb.TYPE_CODE_PTR:
        target_address = int(value)
        variable_snapshot["value"] = hex(target_address)
        variable_snapshot["targetAddress"] = variable_snapshot["value"]

        pointee_type = canonical.target()
        unqualified_pointee_type = pointee_type.strip_typedefs().unqualified()
        if unqualified_pointee_type == gdb.lookup_type("char"):
            variable_snapshot["isCharPointer"] = True

        for block in heap_snapshot.heap_blocks:
            block_start_address = int(block["address"], 16)
            if not (block_start_address <= target_address < block_start_address + block["byteSize"]):
                continue
            if "valueSnapshots" in block or unqualified_pointee_type.code == gdb.TYPE_CODE_VOID:
                break

            pointee_type_size = pointee_type.sizeof
            if pointee_type_size == 0:
                break
            block["valueSnapshots"] = []
            pointer_type = pointee_type.pointer()
            element_count = block["byteSize"] // pointee_type_size
            for index in range(element_count):
                element_address = block_start_address + index * pointee_type_size
                element = gdb.Value(element_address).cast(pointer_type).dereference()
                element_snapshot = create_variable_snapshot(element)
                block["valueSnapshots"].append(element_snapshot)
            break
    elif canonical.unqualified().name in ("char", "signed char", "unsigned char"):
        char_literal = value.format_string(format="c").split(" ", 1)[-1]
        variable_snapshot["value"] = r"'\0'" if char_literal == r"'\000'" else char_literal
    else:
        variable_snapshot["value"] = str(value)
    return variable_snapshot
