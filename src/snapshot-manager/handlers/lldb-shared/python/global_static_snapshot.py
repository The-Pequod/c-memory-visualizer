import lldb
from variable_snapshot import create_variable_snapshot


global_and_static_variable_lists = None


def collect_global_and_static_variables():
    global global_and_static_variable_lists

    # Build the global and static variable lists on the first stop.
    if global_and_static_variable_lists is None:
        global_and_static_variable_lists = {"globals": [], "statics": []}
        category_by_value_type = {
            lldb.eValueTypeVariableGlobal: "globals",
            lldb.eValueTypeVariableStatic: "statics",
        }
        target = lldb.debugger.GetSelectedTarget()
        executable = target.FindModule(target.GetExecutable())

        # Collect static variables declared inside functions.
        for symbol_context in target.FindGlobalFunctions(".*", 0xFFFFFFFF, lldb.eMatchTypeRegex):
            if symbol_context.GetModule() != executable:
                continue
            function = symbol_context.GetFunction()
            if not function.IsValid():
                continue

            function_name = function.GetName()
            # Traverse the function's lexical blocks depth-first.
            # In the tested Windows DWARF builds, Clang recorded statics in the function's
            # outer block even when they were declared in a nested block. GCC recorded
            # them in the blocks where they were declared.
            blocks = [function.GetBlock()]
            while blocks:
                block = blocks.pop()
                for value in block.GetVariables(target, False, False, True):
                    category = category_by_value_type.get(value.GetValueType())
                    if category is not None:
                        global_and_static_variable_lists[category].append((value, function_name))
                child = block.GetFirstChild()
                while child.IsValid():
                    blocks.append(child)
                    child = child.GetSibling()

        # Collect global variables and file-scope static variables.
        for value in target.FindGlobalVariables(".*", 0xFFFFFFFF, lldb.eMatchTypeRegex):
            if value.GetAddress().GetModule() != executable:
                continue

            category = category_by_value_type.get(value.GetValueType())
            if category is not None:
                global_and_static_variable_lists[category].append((value, None))

    # Read current values from the saved global and static variable lists at each stop.
    global_and_static_snapshots = {"globals": [], "statics": []}
    for category, variables_in_category in global_and_static_variable_lists.items():
        for value, function_name in variables_in_category:
            if value.GetLoadAddress() == lldb.LLDB_INVALID_ADDRESS:
                continue

            variable_snapshot = create_variable_snapshot(value)
            if function_name:
                variable_snapshot["functionName"] = function_name
            global_and_static_snapshots[category].append(variable_snapshot)
    return global_and_static_snapshots
