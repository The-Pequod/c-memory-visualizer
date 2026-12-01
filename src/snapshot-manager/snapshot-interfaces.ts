export interface MemorySnapshot
{
    frames: FrameSnapshot[];
    statics: VariableSnapshot[];
    globals: VariableSnapshot[];
    heapBlockSnapshots: HeapBlockSnapshot[];
}

export interface FrameSnapshot
{
    frameId: number;  // Distinguishes frames with the same function name, as in recursive calls.
    name: string;
    variables: VariableSnapshot[];
}

export interface VariableSnapshot
{
    type: string;
    byteSize: number;
    value: string | null;   // May be null for structs (see members) and arrays (see elements).
    address: string;
    name?: string;  // Omitted for elements identified by index.
    memoryRegion?: "stack" | "data" | "rdata" | "unknown";  // Set only on top-level variable snapshots.

    members?: VariableSnapshot[];
    elements?: VariableSnapshot[];

    targetAddress?: string;
    isCharPointer?: true;   // Used to select pointers for .rdata text previews.

    functionName?: string;  // Set only for static variables declared inside a function.
    targetPreviewBytes?: number[];  // Bytes from .rdata for showing a text preview of a char pointer's target.
}

export interface HeapBlockSnapshot
{
    address: string;
    byteSize: number;
    rawBytes?: number[];    // Bytes for displaying a heap block as untyped memory.
    valueSnapshots?: VariableSnapshot[];    // Values from the heap block, interpreted using the pointee type.
    memoryRegion: "heap";
}