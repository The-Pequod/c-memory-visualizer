import { calculateAddressRowOffset, calculateMaximumPageHeight } from "./page-row-layout.js";
import { containsAddress, isCompositeArray } from "../variable-structure.js";

export const bytesPerRow = 8;
const maximumRowsPerPage = 8;

export function createWindowPages(variable, gridMetrics)
{
    const regions = [];
    if (variable.previewBytes) {
        addTextRows(0, variable.byteSize);
    }
    else if (variable.memoryRegion === "heap") {
        const start = BigInt(variable.address);
        const typed = variable.typedVariable;
        if (typed) {
            const offset = Number(BigInt(typed.address) - start);
            addUntypedBytes(0, offset);
            addVariable(typed);
            addUntypedBytes(offset + typed.byteSize, variable.byteSize - offset - typed.byteSize);
        }
        else {
            addUntypedBytes(0, variable.byteSize);
        }
    }
    else {
        addVariable(variable);
    }

    let count = 0;
    let height = 0;
    for (const region of regions) {
        region.firstPage = count;
        count += region.count;
        height = Math.max(height, region.height);
    }

    return {
        count, height,
        getPage(index)
        {
            const region = regions.find(region => index < region.firstPage + region.count);
            return region.getPage(index - region.firstPage);
        },
        findAddressPage(address)
        {
            const region = findAddressRegion(address);
            return region.firstPage + region.findAddressPage(address);
        },
        getAddressRowPosition(address)
        {
            const region = findAddressRegion(address);
            const pageIndex = region.findAddressPage(address);
            return { pageIndex: region.firstPage + pageIndex, rowCenter: region.getAddressRowCenter(address, pageIndex) };
        }
    };

    function findAddressRegion(address)
    {
        return regions.find(region => containsAddress(region.address, region.byteSize, address));
    }

    function addVariable(root)
    {
        if (root.elements?.length && !isCompositeArray(root)) {
            const elementSize = root.byteSize / root.elements.length;
            if (bytesPerRow * maximumRowsPerPage % elementSize === 0) {
                const base = BigInt(root.address);
                addUniformPages(base, root.byteSize, (offset, length) =>
                {
                    const firstElementIndex = offset / elementSize;
                    const pageAddress = base + BigInt(offset);
                    const elements = root.elements.slice(firstElementIndex, firstElementIndex + length / elementSize);
                    const pageRoot = {
                        ...root, firstElementIndex, address: pageAddress, byteSize: length, elements
                    };
                    return groupVariableRowsIntoPages(pageRoot).pages[0].page;
                });
                return;
            }
        }
        const { pages } = groupVariableRowsIntoPages(root);
        regions.push({
            address: BigInt(root.address), byteSize: root.byteSize, count: pages.length,
            height: calculateMaximumPageHeight(pages, gridMetrics),
            getPage: index => pages[index].page,
            getAddressRowCenter: (target, index) => calculateAddressRowOffset(pages[index].page, target, gridMetrics),
            findAddressPage: address => pages.findIndex(({ page }) => page.some(({ row }) =>
                row.values.some(value => containsAddress(row.address + BigInt(value.byteOffset), value.byteSize, address))))
        });
    }

    function addTextRows(offset, length)
    {
        const base = BigInt(variable.address) + BigInt(offset);
        addUniformPages(base, length, (pageOffset, pageSize) =>
        {
            const page = [];
            for (let start = pageOffset; start < pageOffset + pageSize; start += bytesPerRow) {
                const address = base + BigInt(start);
                const size = Math.min(bytesPerRow, pageOffset + pageSize - start);
                const index = offset + start;
                const segment = {
                    name: "Bytes " + index + "–" + (index + size - 1), address, byteSize: size,
                    value: variable.previewBytes ? formatPreviewBytes(variable.previewBytes, index, size) : variable.untypedByteLabel
                };
                page.push({ row: { address, parents: [], values: [{ variable: segment, byteOffset: 0, byteSize: size }] } });
            }
            return page;
        });
    }

    function addUntypedBytes(offset, length)
    {
        if (length === 0) {
            return;
        }
        if (variable.untypedByteLabel) {
            addTextRows(offset, length);
            return;
        }

        const blockAddress = BigInt(variable.address);
        addUniformPages(blockAddress + BigInt(offset), length, (pageOffset, pageSize) =>
        {
            const page = [];
            const pageStart = offset + pageOffset;
            const pageEnd = pageStart + pageSize;
            for (let rowOffset = pageStart; rowOffset < pageEnd; rowOffset += bytesPerRow) {
                const rowAddress = blockAddress + BigInt(rowOffset);
                const rowSize = Math.min(bytesPerRow, pageEnd - rowOffset);
                const values = [];
                for (let column = 0; column < rowSize; ++column) {
                    const byteOffset = rowOffset + column;
                    const byte = {
                        address: rowAddress + BigInt(column), byteSize: 1,
                        value: variable.rawBytes[byteOffset], byteOffset
                    };
                    values.push({ variable: byte, byteOffset: column, byteSize: 1 });
                }
                page.push({ row: { address: rowAddress, parents: [variable], values } });
            }
            return page;
        });
    }

    function addUniformPages(address, length, buildPage)
    {
        const bytesPerPage = bytesPerRow * maximumRowsPerPage;
        regions.push({
            address, byteSize: length, count: Math.ceil(length / bytesPerPage),
            height: Math.min(Math.ceil(length / bytesPerRow), maximumRowsPerPage) * gridMetrics.byteRowHeight,
            findAddressPage: target => Math.floor(Number(target - address) / bytesPerPage),
            getAddressRowCenter(target, index)
            {
                const byteOffset = Number(target - address) - index * bytesPerPage;
                const rowIndex = Math.floor(byteOffset / bytesPerRow);
                return (rowIndex + 0.5) * gridMetrics.byteRowHeight;
            },
            getPage(index)
            {
                const offset = index * bytesPerPage;
                return buildPage(offset, Math.min(bytesPerPage, length - offset));
            }
        });
    }
}

function groupVariableRowsIntoPages(variable)
{
    const memoryRows = [];
    const rootGroup = appendVariable(variable, BigInt(variable.address), variable.byteSize, []);
    const rowGroups = [];
    collectPageGroups(rootGroup);

    const pageRanges = [];
    for (const rowGroup of rowGroups) {
        const previousPage = pageRanges.at(-1);

        if (previousPage && rowGroup.endRow - previousPage.startRow <= maximumRowsPerPage) {
            previousPage.endRow = rowGroup.endRow;
        }
        else {
            pageRanges.push({ startRow: rowGroup.startRow, endRow: rowGroup.endRow });
        }
    }

    return {
        pages: pageRanges.map(pageRange => ({
            page: memoryRows.slice(pageRange.startRow, pageRange.endRow)
        }))
    };

    function appendRows(address, byteSize, parents, getValue, isPadding = false)
    {
        for (let byteOffset = 0; byteOffset < byteSize; byteOffset += bytesPerRow) {
            const values = [];
            const rowByteSize = Math.min(bytesPerRow, byteSize - byteOffset);
            let usedBytes = 0;

            while (usedBytes < rowByteSize) {
                const value = getValue(byteOffset + usedBytes);
                const segmentByteSize = Math.min(value.remainingBytes, rowByteSize - usedBytes);
                values.push({
                    variable: value.variable,
                    byteOffset: usedBytes,
                    byteSize: segmentByteSize,
                    isPadding
                });
                usedBytes += segmentByteSize;
            }

            memoryRows.push({ row: { address: address + BigInt(byteOffset), parents, values } });
        }
    }

    function appendPadding(address, byteSize, parents, parentGroup)
    {
        if (byteSize <= 0) {
            return;
        }

        const startRow = memoryRows.length;
        appendRows(address, byteSize, parents, byteOffset => ({
            variable: undefined,
            remainingBytes: byteSize - byteOffset
        }), true);
        parentGroup.children.push({ startRow, endRow: memoryRows.length, children: [] });
    }

    function appendVariable(variableNode, address, byteSize, parents)
    {
        const variableGroup = { startRow: memoryRows.length, children: [] };
        const isComposite = variableNode.members !== undefined || isCompositeArray(variableNode);
        const childParents = variableNode.members !== undefined || variableNode.elements?.length
            ? [...parents, variableNode] : parents;

        if (variableNode.members !== undefined) {
            const membersByAddress = [...variableNode.members];
            membersByAddress.sort((firstMember, secondMember) =>
            {
                const firstAddress = BigInt(firstMember.address);
                const secondAddress = BigInt(secondMember.address);
                return firstAddress < secondAddress ? -1 : firstAddress > secondAddress ? 1 : 0;
            });

            let previousEndAddress = address;
            for (const member of membersByAddress) {
                const memberAddress = BigInt(member.address);
                appendPadding(previousEndAddress, Number(memberAddress - previousEndAddress), childParents, variableGroup);
                variableGroup.children.push(appendVariable(member, memberAddress, member.byteSize, childParents));

                const memberEndAddress = memberAddress + BigInt(member.byteSize);
                if (memberEndAddress > previousEndAddress) {
                    previousEndAddress = memberEndAddress;
                }
            }

            appendPadding(previousEndAddress, Number(address + BigInt(byteSize) - previousEndAddress), childParents, variableGroup);
        }
        else if (isComposite) {
            const elementByteSize = byteSize / variableNode.elements.length;
            for (let elementIndex = 0; elementIndex < variableNode.elements.length; ++elementIndex) {
                const elementAddress = address + BigInt(elementIndex * elementByteSize);
                variableGroup.children.push(appendVariable(
                    variableNode.elements[elementIndex], elementAddress, elementByteSize, childParents
                ));
            }
        }
        else if (variableNode.elements?.length) {
            const elementByteSize = byteSize / variableNode.elements.length;
            appendRows(address, byteSize, childParents, byteOffset => ({
                variable: variableNode.elements[Math.floor(byteOffset / elementByteSize)],
                remainingBytes: elementByteSize - byteOffset % elementByteSize
            }));
        }
        else {
            appendRows(address, byteSize, parents, byteOffset => ({
                variable: variableNode,
                remainingBytes: byteSize - byteOffset
            }));
        }

        variableGroup.endRow = memoryRows.length;
        return variableGroup;
    }

    function collectPageGroups(variableGroup)
    {
        const rowCount = variableGroup.endRow - variableGroup.startRow;
        if (rowCount <= maximumRowsPerPage) {
            rowGroups.push(variableGroup);
        }
        else if (variableGroup.children.length) {
            for (const childGroup of variableGroup.children) {
                collectPageGroups(childGroup);
            }
        }
        else {
            for (let startRow = variableGroup.startRow; startRow < variableGroup.endRow; startRow += maximumRowsPerPage) {
                rowGroups.push({ startRow, endRow: Math.min(variableGroup.endRow, startRow + maximumRowsPerPage) });
            }
        }
    }
}

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function formatPreviewBytes(bytes, start, length)
{
    let text = "";
    for (let index = Math.max(0, start - 3); index < start + length;) {
        const first = bytes[index];
        let width = first < 0x80 ? 1 : first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
        let escaped;
        try {
            const character = utf8.decode(Uint8Array.from(bytes.slice(index, index + width)));
            escaped = character === "\0" ? "\\0" : JSON.stringify(character).slice(1, -1);
        }
        catch {
            escaped = "\\x" + first.toString(16).padStart(2, "0");
            width = 1;
        }
        if (index >= start) {
            text += escaped;
        }
        index += width;
    }
    return '"' + text + '"';
}
