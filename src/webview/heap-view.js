export function createHeapWindowData(block)
{
    const name = "Heap block " + block.address;
    let type = "Raw bytes";
    let typedVariable;
    let untypedByteLabel;

    const { valueSnapshots } = block;
    if (valueSnapshots?.length) {
        const first = valueSnapshots[0];
        const count = valueSnapshots.length;
        type = count === 1 ? first.type : first.type + " × " + count;
        untypedByteLabel = "Outside typed range";
        if (count === 1) {
            typedVariable = { ...first, name, type };
        }
        else {
            const last = valueSnapshots.at(-1);
            const byteSize = Number(BigInt(last.address) - BigInt(first.address)) + last.byteSize;
            typedVariable = { name, type, address: first.address, byteSize, elements: valueSnapshots };
        }
    }
    else if (valueSnapshots) {
        type = "Typed value unavailable";
        untypedByteLabel = "Unavailable";
    }

    return { ...block, memoryRegion: "heap", name, type, typedVariable, untypedByteLabel };
}
