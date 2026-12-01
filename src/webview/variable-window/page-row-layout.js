import { containsAddress, getElementIndex, getElementType, getVariablePath, isCompositeArray } from "../variable-structure.js";

export function arrangePageRow(row, previousRow, scopePlacements, firstDisplayRow)
{
    const hasGap = previousRow?.parents.some(variable =>
        variable !== previousRow.parents[0] && variable.members !== undefined && !row.parents.includes(variable)
    );
    const group = row.parents.findLast(isGroup);
    const previousGroup = previousRow?.parents.findLast(isGroup);
    const showHeading = group !== undefined && group !== previousGroup
        && (group !== row.parents[0] || previousGroup !== undefined);
    const headingRow = firstDisplayRow + (hasGap ? 1 : 0);
    const displayRow = headingRow + (showHeading ? 1 : 0);
    const dividers = new Set();
    let heading;
    let parentScope;

    for (let index = 0; index < row.parents.length; ++index) {
        const variable = row.parents[index];
        const parents = row.parents.slice(0, index);
        parentScope = placeScope(variable, parents);
        if (showHeading && variable === group) {
            heading = { variableInfo: parentScope.variableInfo, path: getVariablePath(variable, parents) };
            if (variable.members !== undefined) {
                dividers.add(displayRow);
            }
        }
    }

    const parentVariable = row.parents.at(-1);
    let valueScope = parentScope;
    if (row.values[0].isPadding) {
        const paddingInfo = getPaddingInfo(row.address, parentScope.variableInfo);
        valueScope = placeScope(undefined, row.parents, paddingInfo);
    }
    else if (!parentVariable || isGroup(parentVariable)) {
        valueScope = placeScope(row.values[0].variable, row.parents);
    }

    return { displayRow, valueScope, heading, headingRow, dividers, hasGap };

    function placeScope(variable, parents, paddingInfo)
    {
        const scopeId = variable ?? paddingInfo.address;
        let scope = scopePlacements.get(scopeId);
        if (!scope) {
            const variableInfo = paddingInfo ?? getVariableInfo(variable, parents);
            const isGroupScope = variable !== undefined && isGroup(variable);
            const firstRow = showHeading && isGroupScope ? headingRow : displayRow;
            scope = { variableInfo, firstRow, lastRow: displayRow, showInfoLabel: !variableInfo.isRoot && !isGroupScope };
            scopePlacements.set(scopeId, scope);
            const parent = parents.at(-1);
            if (!hasGap && parent?.members !== undefined && previousRow?.parents.includes(parent)) {
                dividers.add(firstRow);
            }
        }
        scope.lastRow = displayRow;
        return scope;
    }
}

function isGroup(variable)
{
    return variable.members !== undefined || isCompositeArray(variable);
}

export function calculateMaximumPageHeight(pages, gridMetrics)
{
    let maximumPageHeight = 0;
    for (const { page } of pages) {
        const scopePlacements = new Map();
        let firstDisplayRow = 1;
        let height = 0;
        let previousRow;

        for (const { row } of page) {
            const rowLayout = arrangePageRow(row, previousRow, scopePlacements, firstDisplayRow);
            height += gridMetrics.byteRowHeight;
            if (rowLayout.heading) {
                height += gridMetrics.headingHeight;
            }
            if (rowLayout.hasGap) {
                height += gridMetrics.groupGapHeight;
            }
            firstDisplayRow = rowLayout.displayRow + 1;
            previousRow = row;
        }

        maximumPageHeight = Math.max(maximumPageHeight, height);
    }

    return maximumPageHeight;
}

export function calculateAddressRowOffset(page, targetAddress, gridMetrics)
{
    const scopePlacements = new Map();
    let firstDisplayRow = 1;
    let height = 0;
    let previousRow;

    for (const { row } of page) {
        const rowLayout = arrangePageRow(row, previousRow, scopePlacements, firstDisplayRow);
        if (rowLayout.heading) {
            height += gridMetrics.headingHeight;
        }
        if (rowLayout.hasGap) {
            height += gridMetrics.groupGapHeight;
        }

        if (row.values.some(value => containsAddress(
            row.address + BigInt(value.byteOffset), value.byteSize, targetAddress
        ))) {
            return height + gridMetrics.byteRowHeight / 2;
        }

        height += gridMetrics.byteRowHeight;
        firstDisplayRow = rowLayout.displayRow + 1;
        previousRow = row;
    }
}

export function getVariableInfo(variable, parents)
{
    const chain = [...parents, variable];
    const rootVariable = chain[0];
    let address = BigInt(rootVariable.address);
    let byteSize = rootVariable.byteSize;
    let type = rootVariable.type;
    let name = rootVariable.name;

    for (let depth = 1; depth < chain.length; ++depth) {
        const parent = chain[depth - 1];
        const currentVariable = chain[depth];

        if (parent.elements?.length) {
            const index = getElementIndex(parent, currentVariable);
            byteSize /= parent.elements.length;
            address += BigInt(index * byteSize);
            type = currentVariable.type || getElementType(type);
            name = "[" + index + "]";
        }
        else {
            address = BigInt(currentVariable.address);
            byteSize = currentVariable.byteSize;
            type = currentVariable.type;
            name = currentVariable.name;
        }
    }

    return {
        variable,
        address,
        byteSize,
        type,
        name,
        isRoot: parents.length === 0
    };
}

function getPaddingInfo(address, parentInfo)
{
    let startAddress = parentInfo.address;
    let endAddress = parentInfo.address + BigInt(parentInfo.byteSize);
    let previousMember;

    for (const member of parentInfo.variable.members) {
        const memberAddress = BigInt(member.address);
        const memberEnd = memberAddress + BigInt(member.byteSize);
        if (memberEnd <= address && memberEnd >= startAddress) {
            startAddress = memberEnd;
            previousMember = member;
        }
        if (memberAddress > address && memberAddress < endAddress) {
            endAddress = memberAddress;
        }
    }

    return {
        variable: undefined,
        address: startAddress,
        byteSize: Number(endAddress - startAddress),
        type: "",
        name: "padding",
        isRoot: false,
        isPadding: true,
        previousMember
    };
}
