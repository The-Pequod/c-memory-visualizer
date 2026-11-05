import lldb

#
pending_block = None
heap_blocks = []

#
def __lldb_init_module(debugger, internal_dict):

    target = debugger.GetSelectedTarget()
    
    malloc_bp = target.BreakpointCreateByName("malloc")
    malloc_bp.SetScriptCallbackFunction("heap_tracker.on_malloc")

    calloc_bp = target.BreakpointCreateByName("calloc")
    calloc_bp.SetScriptCallbackFunction("heap_tracker.on_calloc")

    realloc_bp = target.BreakpointCreateByName("realloc")
    realloc_bp.SetScriptCallbackFunction("heap_tracker.on_realloc")

    free_bp = target.BreakpointCreateByName("free")
    free_bp.SetScriptCallbackFunction("heap_tracker.on_free")

#
def on_malloc(frame, bp_loc, internal_dict):

    caller = frame.GetThread().GetFrameAtIndex(1)
    line_entry = caller.GetLineEntry()

    if line_entry.IsValid():

        error = lldb.SBError()
        byte_size = frame.FindRegister("rcx").GetValueAsUnsigned(error)
        
        if error.Fail():
            print(f"[HeapTracker] malloc 크기 조회 실패: {error}")
            return False
        
        save_allocation_size(byte_size)
        
        thread = frame.GetThread()
        target = thread.GetProcess().GetTarget()
        return_bp = target.BreakpointCreateByAddress(caller.GetPC())
        return_bp.SetOneShot(True)
        return_bp.SetScriptCallbackFunction("heap_tracker.capture_allocated_address")
        return False
    
    else:
        return False


#
def on_calloc(frame, bp_loc, internal_dict):
    caller = frame.GetThread().GetFrameAtIndex(1)
    line_entry = caller.GetLineEntry()

    if line_entry.IsValid():
        error = lldb.SBError()
        count = frame.FindRegister("rcx").GetValueAsUnsigned(error)

        if error.Fail():
            print(f"[HeapTracker] calloc 개수 조회 실패: {error}")
            return False

        element_byte_size = frame.FindRegister("rdx").GetValueAsUnsigned(error)

        if error.Fail():
            print(f"[HeapTracker] calloc 원소 크기 조회 실패: {error}")
            return False

        byte_size = count * element_byte_size
        save_allocation_size(byte_size)

        thread = frame.GetThread()
        target = thread.GetProcess().GetTarget()
        return_bp = target.BreakpointCreateByAddress(caller.GetPC())
        return_bp.SetOneShot(True)
        return_bp.SetScriptCallbackFunction("heap_tracker.capture_allocated_address")
        return False

    else:
        return False


#
def save_allocation_size(byte_size):
    global pending_block
    pending_block = {"byteSize": byte_size}


#
def capture_allocated_address(frame, bp_loc, internal_dict):
    target = frame.GetThread().GetProcess().GetTarget()
    target.BreakpointDelete(bp_loc.GetBreakpoint().GetID())
    error = lldb.SBError()
    address = frame.FindRegister("rax").GetValueAsUnsigned(error)

    if error.Fail():
        print(f"[HeapTracker] 할당 주소 조회 실패: {error}")
        record_heap_block(None)
        return False

    if address == 0:
        print("[HeapTracker] 메모리 할당 실패")

    record_heap_block(address)

    return False


#
def record_heap_block(address):
    global pending_block

    block = pending_block
    pending_block = None

    if block is None or address is None or address == 0:
        return

    block["address"] = hex(address)
    heap_blocks.append(block)


#
def on_realloc(frame, bp_loc, internal_dict):
    caller = frame.GetThread().GetFrameAtIndex(1)
    line_entry = caller.GetLineEntry()

    if line_entry.IsValid():
        error = lldb.SBError()
        original_address = frame.FindRegister("rcx").GetValueAsUnsigned(error)

        if error.Fail():
            print(f"[HeapTracker] realloc 기존 주소 조회 실패: {error}")
            return False

        byte_size = frame.FindRegister("rdx").GetValueAsUnsigned(error)

        if error.Fail():
            print(f"[HeapTracker] realloc 크기 조회 실패: {error}")
            return False

        save_reallocation_request(original_address, byte_size)

        thread = frame.GetThread()
        target = thread.GetProcess().GetTarget()
        return_bp = target.BreakpointCreateByAddress(caller.GetPC())
        return_bp.SetOneShot(True)
        return_bp.SetScriptCallbackFunction("heap_tracker.capture_reallocated_address")
        return False

    else:
        return False


def save_reallocation_request(original_address, byte_size):
    global pending_block
    pending_block = {"originalAddress": original_address, "byteSize": byte_size}


def capture_reallocated_address(frame, bp_loc, internal_dict):
    target = frame.GetThread().GetProcess().GetTarget()
    target.BreakpointDelete(bp_loc.GetBreakpoint().GetID())
    error = lldb.SBError()
    address = frame.FindRegister("rax").GetValueAsUnsigned(error)

    if error.Fail():
        print(f"[HeapTracker] realloc 반환 주소 조회 실패: {error}")
        update_heap_block(None)
        return False

    update_heap_block(address)
    return False


def update_heap_block(address):
    global pending_block

    block = pending_block
    pending_block = None

    if block is None or address is None:
        return

    original_address = block.pop("originalAddress")

    # Microsoft CRT: realloc(ptr, 0)는 기존 블록을 해제
    if original_address != 0 and block["byteSize"] == 0:
        remove_heap_block(original_address)
        return

    if address == 0:
        return

    remove_heap_block(original_address)
    block["address"] = hex(address)
    heap_blocks.append(block)


def remove_heap_block(address):
    if address == 0:
        return

    address_hex = hex(address)
    for index, block in enumerate(heap_blocks):
        if block["address"] == address_hex:
            heap_blocks.pop(index)
            return


def on_free(frame, bp_loc, internal_dict):
    error = lldb.SBError()
    address = frame.FindRegister("rcx").GetValueAsUnsigned(error)

    if error.Fail():
        print(f"[HeapTracker] 해제 주소 조회 실패: {error}")
        return False

    remove_heap_block(address)
    return False