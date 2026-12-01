export function createHeapWindowData(block)
{
    let type = "Raw bytes";
    let typedVariable;
    let untypedByteLabel;

    const { valueSnapshots } = block;
    if (valueSnapshots?.length) {
        const first = valueSnapshots[0];
        const count = valueSnapshots.length;
        type = count === 1 ? first.type : first.type + " × " + count;
        untypedByteLabel = "?";
        if (count === 1) {
            typedVariable = first;
        }
        else {
            const last = valueSnapshots.at(-1);
            const byteSize = Number(BigInt(last.address) - BigInt(first.address)) + last.byteSize;
            typedVariable = { type, address: first.address, byteSize, elements: valueSnapshots };
        }
    }
    else if (valueSnapshots) {
        type = "";
        untypedByteLabel = "?";
    }

    return { ...block, memoryRegion: "heap", type, typedVariable, untypedByteLabel };
}
