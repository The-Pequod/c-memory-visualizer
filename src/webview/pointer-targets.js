import { containsAddress } from "./variable-structure.js";
import { createVariableKey } from "./variable-and-heap-map.js";

export function createRdataPreviewMap(variableAndHeapMap)
{
    const rdataPreviewMap = new Map();

    for (const variableOrHeapBlock of variableAndHeapMap.values()) {
        if (variableOrHeapBlock.memoryRegion === "heap") {
            for (const valueSnapshot of variableOrHeapBlock.valueSnapshots ?? []) {
                collectRdataPreviews(valueSnapshot);
            }
        }
        else {
            collectRdataPreviews(variableOrHeapBlock);
        }
    }

    return rdataPreviewMap;

    function collectRdataPreviews(variableSnapshot)
    {
        const { targetAddress, targetPreviewBytes } = variableSnapshot;
        if (targetPreviewBytes?.length) {
            const previewKey = createVariableKey(null, null, targetAddress);
            if (!variableAndHeapMap.has(previewKey) && !rdataPreviewMap.has(previewKey)) {
                rdataPreviewMap.set(previewKey, targetPreviewBytes);
            }
        }

        for (const member of variableSnapshot.members ?? []) {
            collectRdataPreviews(member);
        }
        for (const element of variableSnapshot.elements ?? []) {
            collectRdataPreviews(element);
        }
    }
}

export function createPointerTargetMap(variableAndHeapMap, rdataPreviewMap)
{
    const pointerTargetMap = new Map();
    const pointerSnapshots = collectPointerSnapshots(variableAndHeapMap.values());

    for (const pointerSnapshot of pointerSnapshots) {
        const targetAddress = BigInt(pointerSnapshot.targetAddress);
        if (targetAddress === 0n) {
            continue;
        }

        let targetKey;
        for (const [variableKey, variableOrHeapBlock] of variableAndHeapMap) {
            if (containsAddress(BigInt(variableOrHeapBlock.address), variableOrHeapBlock.byteSize, targetAddress)) {
                targetKey = variableKey;
                break;
            }
        }

        if (targetKey === undefined && pointerSnapshot.targetPreviewBytes?.length) {
            const previewKey = createVariableKey(null, null, pointerSnapshot.targetAddress);
            if (rdataPreviewMap.has(previewKey)) {
                targetKey = previewKey;
            }
        }

        if (targetKey !== undefined) {
            pointerTargetMap.set(pointerSnapshot.address, {
                targetKey,
                targetAddress: pointerSnapshot.targetAddress
            });
        }
    }

    return pointerTargetMap;
}

function collectPointerSnapshots(snapshots, pointerSnapshots = [])
{
    for (const snapshot of snapshots) {
        if (snapshot.memoryRegion === "heap") {
            collectPointerSnapshots(snapshot.valueSnapshots ?? [], pointerSnapshots);
            continue;
        }

        if (snapshot.targetAddress !== undefined) {
            pointerSnapshots.push(snapshot);
        }

        if (snapshot.members?.length) {
            collectPointerSnapshots(snapshot.members, pointerSnapshots);
        }
        if (snapshot.elements?.length) {
            collectPointerSnapshots(snapshot.elements, pointerSnapshots);
        }
    }

    return pointerSnapshots;
}
