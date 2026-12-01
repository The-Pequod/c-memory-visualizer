export function createVariableAndHeapMap(memorySnapshot)
{
    const variableAndHeapMap = new Map();

    // Populate the map with local variables and arguments from each stack frame.
    for (const frame of memorySnapshot.frames) {
        for (const rootVariable of frame.variables) {
            const variableKey = createVariableKey(frame.name, rootVariable.name, rootVariable.address);
            variableAndHeapMap.set(variableKey, rootVariable);
        }
    }

    // Populate the map with global and static variables.
    for (const variables of [memorySnapshot.globals, memorySnapshot.statics]) {
        for (const rootVariable of variables) {
            const variableKey = createVariableKey(rootVariable.functionName ?? null, rootVariable.name, rootVariable.address);
            variableAndHeapMap.set(variableKey, rootVariable);
        }
    }

    // Populate the map with nonempty heap blocks.
    for (const block of memorySnapshot.heapBlockSnapshots) {
        if (block.byteSize === 0) {
            continue;
        }
        const blockKey = createVariableKey(null, null, block.address);
        variableAndHeapMap.set(blockKey, block);
    }

    return variableAndHeapMap;
}

export function createVariableKey(functionName, name, address)
{
    return JSON.stringify([functionName, name, address]);
}

// Get the function name for search results and variable window headers.
export function getFunctionNameFromKey(variableKey)
{
    const [functionName] = JSON.parse(variableKey);
    return functionName;
}
