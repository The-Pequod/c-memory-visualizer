import { createHtmlElement } from "../webview-elements.js";
import { arrangePageRow, getVariableInfo } from "./page-row-layout.js";

export function updatePageGrid(byteGrid, page, gridMetrics, pageHeight)
{
    let gridGroup = byteGrid.querySelector(".grid-body");
    if (gridGroup) {
        gridGroup.replaceChildren();
    }
    else {
        gridGroup = createHtmlElement("div", "grid-body");
        byteGrid.appendChild(gridGroup);
    }

    const rowHeights = [];
    const scopePlacements = new Map();
    const memberDividers = new Set();
    let previousRow;

    for (const { row } of page) {
        const rowLayout = arrangePageRow(row, previousRow, scopePlacements, rowHeights.length + 1);
        if (rowLayout.hasGap) {
            rowHeights.push(gridMetrics.groupGapHeight + "px");
            const gap = createHtmlElement("div", "scope-gap");
            gap.style.gridColumn = "1 / -1";
            gap.style.gridRow = String(rowHeights.length);
            gridGroup.appendChild(gap);
        }
        if (rowLayout.heading) {
            rowHeights.push(gridMetrics.headingHeight + "px");
            const { variableInfo, path } = rowLayout.heading;
            createInfoLabel(gridGroup, variableInfo, path, rowLayout.headingRow, 1, "1 / -1", true);
        }
        rowHeights.push(gridMetrics.byteRowHeight + "px");
        for (const displayRow of rowLayout.dividers) {
            memberDividers.add(displayRow);
        }

        const address = createHtmlElement("div", "row-address", "0x" + row.address.toString(16));
        address.style.gridRow = String(rowLayout.displayRow);
        gridGroup.appendChild(address);

        const rowVariableInfo = rowLayout.valueScope.variableInfo;
        for (const value of row.values) {
            const info = rowVariableInfo.variable === value.variable ? rowVariableInfo : getVariableInfo(value.variable, row.parents);
            const valueBlock = createValueBlock(
                gridGroup, row.address, value, info.address, info.type, rowLayout.displayRow, !previousRow,
                gridMetrics.infoColumnCount
            );
            if (valueBlock.classList.contains("pointer-cell")) {
                createFollowButton(gridGroup, info.address, valueBlock.style.gridColumn, rowLayout.displayRow);
            }
        }
        previousRow = row;
    }

    for (const scope of scopePlacements.values()) {
        const info = scope.variableInfo;
        if (scope.showInfoLabel) {
            createInfoLabel(gridGroup, info, info.name, scope.firstRow, scope.lastRow - scope.firstRow + 1,
                "1 / span " + gridMetrics.infoColumnCount, false);
        }
        createScopeFrame(gridGroup, scope);
    }
    for (const displayRow of memberDividers) {
        const divider = createHtmlElement("div", "member-divider");
        divider.style.gridColumn = "1 / -1";
        divider.style.gridRow = String(displayRow);
        gridGroup.appendChild(divider);
    }

    gridGroup.style.minHeight = pageHeight + "px";
    gridGroup.style.gridTemplateRows = rowHeights.join(" ");
}

function createValueBlock(gridGroup, rowAddress, value, valueAddress, valueType, displayRow, isFirstRow, infoColumnCount)
{
    const address = rowAddress + BigInt(value.byteOffset);
    const startsValue = address === valueAddress;
    let displayedValue = "";
    if (value.isPadding) {
        displayedValue = "PAD";
    }
    else if (startsValue) {
        displayedValue = value.variable.value ?? "?";
    }
    else if (isFirstRow) {
        displayedValue = value.variable.value ?? "";
    }

    const valueBlock = createHtmlElement("div", "value-block", displayedValue);
    if (value.isPadding) {
        valueBlock.classList.add("padding-cell");
    }
    if (startsValue && (value.variable?.targetAddress !== undefined || /[*&]/.test(valueType))) {
        valueBlock.classList.add("pointer-cell");
    }
    valueBlock.style.gridColumn = (infoColumnCount + 2 + value.byteOffset) + " / span " + value.byteSize;
    valueBlock.style.gridRow = String(displayRow);
    valueBlock.style.setProperty("--byte-span", String(value.byteSize));
    valueBlock.dataset.address = "0x" + address.toString(16);
    valueBlock.dataset.byteSize = String(value.byteSize);
    gridGroup.appendChild(valueBlock);
    return valueBlock;
}

function createFollowButton(gridGroup, pointerAddress, gridColumn, displayRow)
{
    const button = createHtmlElement("button", "follow-pointer", "Follow pointer");
    button.type = "button";
    button.style.gridColumn = gridColumn;
    button.style.gridRow = String(displayRow);
    button.dataset.pointerAddress = "0x" + pointerAddress.toString(16);
    button.disabled = true;
    gridGroup.appendChild(button);
}

function createInfoLabel(gridGroup, info, name, firstRow, rowCount, gridColumn, isHeading)
{
    const isStruct = info.variable?.members !== undefined;
    const infoElement = createHtmlElement("div", "info-block");

    if (isHeading) {
        infoElement.classList.add("scope-heading");
    }
    else if (info.isPadding) {
        infoElement.classList.add("padding-info");
    }
    if (isStruct) {
        infoElement.classList.add("structure-info");
    }
    infoElement.style.gridColumn = gridColumn;
    infoElement.style.gridRow = firstRow + " / span " + rowCount;

    const infoContent = createHtmlElement("div", "info-content");
    const nameElement = createHtmlElement("span", "variable-name", name);
    if (isHeading) {
        nameElement.title = name;
    }
    const metadataElement = createHtmlElement("span", "variable-type-and-size");
    if (info.type) {
        metadataElement.appendChild(createHtmlElement("span", "variable-type", info.type));
    }
    if (info.isRoot || isStruct || info.isPadding) {
        metadataElement.appendChild(createHtmlElement("span", "variable-size", info.byteSize + "B"));
    }
    infoContent.append(nameElement, metadataElement);
    infoElement.appendChild(infoContent);
    gridGroup.appendChild(infoElement);
}

function createScopeFrame(gridGroup, scope)
{
    const info = scope.variableInfo;
    const isStruct = info.variable?.members !== undefined;
    const childVariables = info.variable?.members || info.variable?.elements || [];
    const framedByWindow = info.isRoot && childVariables.some(child => child.members !== undefined);
    const followsStructure = info.previousMember?.members !== undefined;
    const drawFrame = info.isRoot || isStruct || info.variable?.elements?.length;
    if ((!drawFrame || framedByWindow) && !followsStructure) {
        return;
    }

    if (isStruct && !info.isRoot) {
        placeScopeFrame(gridGroup, createHtmlElement("div", "scope-surface"), scope);
    }
    placeScopeFrame(gridGroup, createHtmlElement("div", "scope-frame"), scope);
}

function placeScopeFrame(gridGroup, frame, scope)
{
    frame.style.gridColumn = "1 / -1";
    frame.style.gridRow = scope.firstRow + " / span " + (scope.lastRow - scope.firstRow + 1);
    gridGroup.appendChild(frame);
}
