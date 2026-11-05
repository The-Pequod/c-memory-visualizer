import gdb

#
pending_block = None
heap_blocks = []


#
def setup_heap_breakpoints():
    HeapBreakpoint("malloc", on_malloc)
    HeapBreakpoint("calloc", on_calloc)
    HeapBreakpoint("realloc", on_realloc)
    HeapBreakpoint("free", on_free)


#
class HeapBreakpoint(gdb.Breakpoint):
    def __init__(self, function_name, callback):
        super().__init__(function_name, internal=True)
        self.callback = callback

    def stop(self):
        self.callback(gdb.newest_frame())
        return False


#
class HeapReturnBreakpoint(gdb.FinishBreakpoint):
    def __init__(self, frame, callback):
        super().__init__(frame, internal=True)
        self.callback = callback

    def stop(self):
        self.callback(gdb.newest_frame())
        return False


#
def on_malloc(frame):

    caller = frame.older()
    if caller is None:
        return
    
    line_entry = caller.find_sal()
    if line_entry.symtab is None or line_entry.line == 0:
        return

    try:
        byte_size = int(frame.read_register("rcx"))
    
    except gdb.error as error:
        print(f"[HeapTracker] malloc 크기 조회 실패: {error}")
        return
        
    save_allocation_size(byte_size)

    HeapReturnBreakpoint(frame, capture_allocated_address)


#
def on_calloc(frame):

    caller = frame.older()
    if caller is None:
        return
    
    line_entry = caller.find_sal()
    if line_entry.symtab is None or line_entry.line == 0:
        return

    try:
        count = int(frame.read_register("rcx"))
    except gdb.error as error:
        print(f"[HeapTracker] calloc 원소 개수 조회 실패: {error}")
        return

    try:
        element_byte_size = int(frame.read_register("rdx"))
    except gdb.error as error:
        print(f"[HeapTracker] calloc 원소 크기 조회 실패: {error}")
        return 

    byte_size = count * element_byte_size
    save_allocation_size(byte_size)

    HeapReturnBreakpoint(frame, capture_allocated_address)


#
def save_allocation_size(byte_size):
    global pending_block
    pending_block = {"byteSize": byte_size}


#
def capture_allocated_address(frame):

    try:
        address = int(frame.read_register("rax"))
        record_heap_block(address)

    except gdb.error as error:
        print(f"[HeapTracker] 할당 주소 조회 실패: {error}")
        return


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
def on_realloc(frame):
    
    caller = frame.older()
    if caller is None:
        return
    
    line_entry = caller.find_sal()
    if line_entry.symtab is None or line_entry.line == 0:
        return

    try:
        original_address = int(frame.read_register("rcx"))
    except gdb.error as error:
        print(f"[HeapTracker] realloc 기존 주소 조회 실패: {error}")
        return

    try:
        byte_size = int(frame.read_register("rdx"))
    except gdb.error as error:
        print(f"[HeapTracker] realloc 크기 조회 실패: {error}")
        return

    save_reallocation_request(original_address, byte_size)

    HeapReturnBreakpoint(frame, capture_reallocated_address)


#
def save_reallocation_request(original_address, byte_size):
    global pending_block
    pending_block = {"originalAddress": original_address, "byteSize": byte_size}


#
def capture_reallocated_address(frame):

    try:
        new_address = int(frame.read_register("rax"))
    except gdb.error as error:
        print(f"[HeapTracker] realloc 반환 주소 조회 실패: {error}")
        return

    update_heap_block(new_address)
    

#
def update_heap_block(new_address):
    global pending_block

    block = pending_block
    pending_block = None

    if block is None or new_address is None:
        return

    original_address = block.pop("originalAddress")

    # Microsoft CRT: realloc(ptr, 0)는 기존 블록을 해제
    if original_address != 0 and block["byteSize"] == 0:
        remove_heap_block(original_address)
        return

    if new_address == 0:
        return
    
    remove_heap_block(original_address)
    block["address"] = hex(new_address)
    heap_blocks.append(block)


#
def remove_heap_block(address):

    address_hex = hex(address)
    for index, block in enumerate(heap_blocks):
        if block["address"] == address_hex:
            heap_blocks.pop(index)
            return


#
def on_free(frame):

    try:    
        address = int(frame.read_register("rcx"))
    except gdb.error as error:
        print(f"[HeapTracker] free 주소 조회 실패: {error}")
        return

    if address == 0:
        return

    remove_heap_block(address)

#
setup_heap_breakpoints()