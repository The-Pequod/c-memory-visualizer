import gdb


pending_block = None
heap_blocks = []


class AllocationBreakpoint(gdb.Breakpoint):
    def __init__(self, name, callback):
        super().__init__(name, internal=True)
        self.callback = callback

    def stop(self):
        frame = gdb.newest_frame()
        if self.callback is not on_free:
            caller = frame.older()
            if pending_block is not None or caller is None:
                return False
            caller_location = caller.find_sal()
            if caller_location.symtab is None or not caller_location.line:
                return False

        return self.callback(frame)


class AllocationReturn(gdb.FinishBreakpoint):
    def stop(self):
        return on_return(gdb.newest_frame())


def on_malloc(frame):
    global pending_block
    byte_size = int(frame.read_register("rcx"))
    pending_block = {"byteSize": byte_size}
    set_return_breakpoint(frame)
    return False


def on_calloc(frame):
    global pending_block
    count = int(frame.read_register("rcx"))
    element_byte_size = int(frame.read_register("rdx"))
    pending_block = {"byteSize": count * element_byte_size}
    set_return_breakpoint(frame)
    return False


def on_realloc(frame):
    global pending_block
    original_address = int(frame.read_register("rcx"))
    byte_size = int(frame.read_register("rdx"))
    pending_block = {"originalAddress": original_address, "byteSize": byte_size}
    set_return_breakpoint(frame)
    return False


def on_free(frame):
    remove_heap_block(int(frame.read_register("rcx")))
    return False


def set_return_breakpoint(frame):
    AllocationReturn(frame, internal=True)


def on_return(frame):
    address = int(frame.read_register("rax"))
    record_heap_block(address)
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
    if original_address and block["byteSize"] == 0:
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


for operation, callback in (
    ("malloc", on_malloc),
    ("calloc", on_calloc),
    ("realloc", on_realloc),
    ("free", on_free),
):
    AllocationBreakpoint(operation, callback)
