import json
import lldb


pending_block = None
heap_blocks = []


def __lldb_init_module(debugger, internal_dict):
    target = debugger.GetSelectedTarget()
    for operation in ("malloc", "calloc", "realloc", "free"):
        breakpoint = target.BreakpointCreateByName(operation)  # Break on entry to this function.
        breakpoint.SetScriptCallbackFunction("heap_snapshot.on_" + operation)  # Register the callback to run when the breakpoint is hit.


def on_malloc(frame, bp_loc, internal_dict):
    global pending_block
    caller = frame.GetThread().GetFrameAtIndex(1)
    if not caller.GetLineEntry().IsValid() or pending_block is not None:
        return False

    error = lldb.SBError()
    byte_size = frame.FindRegister("rcx").GetValueAsUnsigned(error)  # On Windows x64, malloc receives its size argument in RCX.
    if error.Fail():
        return False

    pending_block = {"byteSize": byte_size}
    set_return_breakpoint(caller)
    return False


def on_calloc(frame, bp_loc, internal_dict):
    global pending_block
    caller = frame.GetThread().GetFrameAtIndex(1)
    if not caller.GetLineEntry().IsValid() or pending_block is not None:
        return False

    error = lldb.SBError()
    count = frame.FindRegister("rcx").GetValueAsUnsigned(error)  # On Windows x64, calloc receives its element count in RCX.
    if error.Fail():
        return False
    element_byte_size = frame.FindRegister("rdx").GetValueAsUnsigned(error)  # On Windows x64, calloc receives its element size in RDX.
    if error.Fail():
        return False

    pending_block = {"byteSize": count * element_byte_size}
    set_return_breakpoint(caller)
    return False


def on_realloc(frame, bp_loc, internal_dict):
    global pending_block
    caller = frame.GetThread().GetFrameAtIndex(1)
    if not caller.GetLineEntry().IsValid() or pending_block is not None:
        return False

    error = lldb.SBError()
    original_address = frame.FindRegister("rcx").GetValueAsUnsigned(error)  # On Windows x64, realloc receives the original block address in RCX.
    if error.Fail():
        return False
    byte_size = frame.FindRegister("rdx").GetValueAsUnsigned(error)  # On Windows x64, realloc receives the new size in RDX.
    if error.Fail():
        return False

    pending_block = {"byteSize": byte_size, "originalAddress": original_address}
    set_return_breakpoint(caller)
    return False


def on_free(frame, bp_loc, internal_dict):
    remove_heap_block(frame.FindRegister("rcx").GetValueAsUnsigned())  # On Windows x64, free receives the address of the block to free in RCX.
    return False


def set_return_breakpoint(caller):
    thread = caller.GetThread()
    target = thread.GetProcess().GetTarget()
    breakpoint = target.BreakpointCreateByAddress(caller.GetPC())  # Break where the caller resumes after the allocation call.
    breakpoint.SetThreadID(thread.GetThreadID())  # Only break on the thread that made the call (optional for single-threaded programs).
    breakpoint.SetScriptCallbackFunction("heap_snapshot.on_return")  # Register the callback to run when the return breakpoint is hit.

# Called when malloc, calloc, or realloc returns.
def on_return(frame, bp_loc, internal_dict):
    address = frame.FindRegister("rax").GetValueAsUnsigned()  # On Windows x64, RAX holds the address returned by the allocation function.
    record_heap_block(address)

    breakpoint_id = bp_loc.GetBreakpoint().GetID()
    target = frame.GetThread().GetProcess().GetTarget()
    target.BreakpointDelete(breakpoint_id)
    return False


def remove_heap_block(address):
    for index, block in enumerate(heap_blocks):
        if block["address"] == hex(address):
            del heap_blocks[index]
            return


def record_heap_block(address):
    global pending_block
    block = pending_block
    pending_block = None
    if block is None:
        return

    original_address = block.pop("originalAddress", 0)
    if original_address and block["byteSize"] == 0:  # The Windows CRT frees the existing block when realloc is called with size zero.
        remove_heap_block(original_address)
        return
    if not address:
        return
    if original_address:    
        remove_heap_block(original_address)

    block["address"] = hex(address)
    block["memoryRegion"] = "heap"
    heap_blocks.append(block)


def clear_heap_value_snapshots():
    for block in heap_blocks:
        block.pop("valueSnapshots", None)

# When lldb-dap runs the custom eval-python command, evaluate the supplied Python expression.
def evaluate_expression(debugger, command, exe_ctx, result, internal_dict):
    result.AppendMessage(json.dumps(eval(command, internal_dict)))
