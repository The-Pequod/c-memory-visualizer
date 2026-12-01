import { containsAddress, getVariablePath, isCompositeArray } from "../variable-structure.js";
import { createHtmlElement, getMemoryRegionDisplayName } from "../webview-elements.js";
import { updatePageGrid } from "./variable-page-html.js";
import { bytesPerRow, createWindowPages } from "./window-pages.js";

export class VariableWindow
{
    constructor(variableKey)
    {
        this.variableKey = variableKey;
        this.gridMetrics = readGridMetrics();

        this.width = 0;
        this.height = 0;

        this.pageIndex = 0;
        this.pagesData = undefined;

        this.VariableWindowHtml = this.createVariableWindowHtml();
        this.pageControlsHtml = undefined;
    }

    createVariableWindowHtml()
    {
        const window = createHtmlElement("article", "variable-window");
        window.style.visibility = "hidden";
    
        const header = createHtmlElement("div", "variable-window-header");
        const locationRow = createHtmlElement("div", "variable-window-location-row");
        const locationLabel = createHtmlElement("div", "window-location");
        const regionName = createHtmlElement("span", "window-region-name");
        const contextSeparator = createHtmlElement("span", "window-context-separator");
        contextSeparator.hidden = true;
        const frameName = createHtmlElement("span", "window-frame-name");
        frameName.hidden = true;
        locationLabel.append(regionName, contextSeparator, frameName);
        const closeButton = createHtmlElement("button", "window-close", "×");
        closeButton.type = "button";
        locationRow.append(locationLabel, closeButton);
    
        const titleRow = createHtmlElement("div", "variable-window-title-row");
        const variableTitle = createHtmlElement("div", "window-variable-title");
        const variableName = createHtmlElement("span", "window-variable-name");
        const metadataElement = createHtmlElement("span", "window-variable-type-and-size");
        const variableType = createHtmlElement("span", "window-variable-type");
        const variableSize = createHtmlElement("span", "window-variable-size");
        metadataElement.append(variableType, variableSize);
        variableTitle.append(variableName, metadataElement);
        titleRow.appendChild(variableTitle);
        header.append(locationRow, titleRow);
    
        const byteGrid = createHtmlElement("div", "variable-window-grid");
        window.append(header, byteGrid);
    
        return {
            window,
            header,
            regionName,
            contextSeparator,
            frameName,
            closeButton,
            variableName,
            variableType,
            variableSize,
            byteGrid
        };
    }

    fillWindowHeader(variableName, variableType, sizeText, memoryRegion, context)
    {
        const variableWindowHtml = this.VariableWindowHtml;
    
        variableWindowHtml.variableName.textContent = variableName;
        variableWindowHtml.variableType.textContent = variableType;
        variableWindowHtml.variableSize.textContent = sizeText;
    
        const hasContext = Boolean(context);
        variableWindowHtml.regionName.textContent = getMemoryRegionDisplayName(memoryRegion);
        variableWindowHtml.contextSeparator.textContent = hasContext ? " › " : "";
        variableWindowHtml.contextSeparator.hidden = !hasContext;
        variableWindowHtml.frameName.textContent = context ?? "";
        variableWindowHtml.frameName.hidden = !hasContext;
    }

    hasInfo(variable)
    {
        return variable.members !== undefined || isCompositeArray(variable);
    }

    setWindowContents(variable, context, targetAddress, onPageChanged)
    {
        const { name, type, byteSize, memoryRegion, previewBytes } = variable;
        const sizeText = previewBytes ? byteSize + "B shown" : byteSize + "B";
        const previewStatus = previewBytes?.at(-1) === 0 ? "" : "NUL not found";
        this.fillWindowHeader(name, previewBytes ? previewStatus : type, sizeText, memoryRegion, context);
        const hasInfo = this.hasInfo(variable.typedVariable ?? variable);
        const gridMetrics = this.gridMetrics;
        const byteGrid = this.VariableWindowHtml.byteGrid;
        if (!this.pagesData || hasInfo !== byteGrid.classList.contains("has-info")) {
            byteGrid.replaceChildren();
            this.createGridColumnHeaders(hasInfo, gridMetrics.infoColumnCount);
        }

        this.pagesData = createWindowPages(variable, gridMetrics);
        this.pageIndex = Math.min(this.pageIndex, this.pagesData.count - 1);
        if (targetAddress !== undefined) {
            this.pageIndex = this.pagesData.findAddressPage(targetAddress);
        }
        if (this.pagesData.count > 1 && !this.pageControlsHtml) {
            this.createPageControls();
            this.registerPageEvents(onPageChanged);
        }
        else if (this.pagesData.count === 1 && this.pageControlsHtml) {
            this.pageControlsHtml.pageControls.remove();
            this.pageControlsHtml = undefined;
        }
        this.updatePageHtml();
    }

    createGridColumnHeaders(hasInfo, infoColumnCount)
    {
        const byteGrid = this.VariableWindowHtml.byteGrid;
        byteGrid.classList.toggle("has-info", hasInfo);
    
        const addressColumn = infoColumnCount + 1;
        const firstByteColumn = addressColumn + 1;
        byteGrid.style.setProperty("--bytes-per-row", String(bytesPerRow));
        const columnTitles = ["info", "addr", ...Array.from({ length: bytesPerRow }, (_, offset) => "+" + offset)];
    
        for (const columnTitle of columnTitles) {
            if (columnTitle === "info" && !hasInfo) {
                continue;
            }
    
            const gridHeaderElement = createHtmlElement("span", "grid-column-header", columnTitle);
    
            if (columnTitle === "info") {
                gridHeaderElement.style.gridColumn = "1 / span " + infoColumnCount;
            }
            else if (columnTitle === "addr") {
                gridHeaderElement.style.gridColumn = String(addressColumn);
            }
            else {
                const byteOffset = Number(columnTitle.slice(1));
                gridHeaderElement.style.gridColumn = String(firstByteColumn + byteOffset);
            }
    
            byteGrid.appendChild(gridHeaderElement);
        }
    }

    createPageControls()
    {
        const pageControls = createHtmlElement("div", "page-controls");
    
        const pageNumberAndRange = createHtmlElement(
            "span", "page-number-and-range"
        );
    
        const pageNumberInput = createHtmlElement("input", "page-number-input");
        pageNumberInput.type = "text";
        pageNumberInput.inputMode = "numeric";
        pageNumberInput.autocomplete = "off";
    
        const pageTotal = createHtmlElement("span", "page-total");
        const pageContentRange = createHtmlElement("span", "page-content-range");
        pageNumberAndRange.append(
            document.createTextNode("Page "),
            pageNumberInput, pageTotal, pageContentRange
        );
    
        const previousButton = createHtmlElement("button", "page-button", "Previous");
        previousButton.type = "button";
    
        const nextButton = createHtmlElement("button", "page-button", "Next");
        nextButton.type = "button";
    
        pageControls.append(pageNumberAndRange, previousButton, nextButton);
        this.VariableWindowHtml.window.appendChild(pageControls);
    
        this.pageControlsHtml = {
            pageControls,
            pageNumberInput,
            pageTotal,
            pageContentRange,
            previousButton,
            nextButton
        };
    }


    changePageToAddress(targetAddress)
    {
        const pageIndex = this.pagesData.findAddressPage(targetAddress);
        return this.changePage(pageIndex);
    }

    changePage(pageIndex)
    {
        if (this.pageIndex === pageIndex) {
            return false;
        }

        this.pageIndex = pageIndex;
        this.updatePageHtml();
        return true;
    }

    updatePageHtml()
    {
        const page = this.pagesData.getPage(this.pageIndex);
        const byteGrid = this.VariableWindowHtml.byteGrid;
        updatePageGrid(byteGrid, page, this.gridMetrics, this.pagesData.height);
    
        const firstRow = page[0].row;
        const pageControlsHtml = this.pageControlsHtml;
        if (pageControlsHtml) {
            const pageCount = this.pagesData.count;
            const lastRow = page.at(-1).row;
            const firstPath = this.describeRowValue(firstRow, firstRow.values[0]);
            const lastPath = this.describeRowValue(lastRow, lastRow.values.at(-1));
            let pageContentRangeText = firstPath;
    
            if (firstPath !== lastPath) {
                pageContentRangeText += " – " + lastPath;
            }
    
            const pageNumberInput = pageControlsHtml.pageNumberInput;
            const inputIsFocused = document.activeElement === pageNumberInput;
            const pageChanged = pageNumberInput.defaultValue !== String(this.pageIndex + 1);
    
            pageNumberInput.style.width = Math.max(2, String(pageCount).length) + "ch";
            if (!inputIsFocused || pageChanged) {
                this.restorePageInput();
            }
    
            pageControlsHtml.pageTotal.textContent = " / " + pageCount;
            pageControlsHtml.pageContentRange.textContent = " · " + pageContentRangeText;
    
            pageControlsHtml.previousButton.disabled = this.pageIndex === 0;
            pageControlsHtml.nextButton.disabled = this.pageIndex === pageCount - 1;
        }
    }

    describeRowValue(row, value)
    {
        if (value.variable?.byteOffset !== undefined) {
            return "Raw byte " + value.variable.byteOffset;
        }
        return getVariablePath(value.variable, row.parents);
    }


    registerPageEvents(onPageChanged)
    {
        const pageControlsHtml = this.pageControlsHtml;
        const pageNumberInput = pageControlsHtml.pageNumberInput;
        pageNumberInput.addEventListener("focus", () => pageNumberInput.select());
        pageNumberInput.addEventListener("click", () => pageNumberInput.select());
        pageNumberInput.addEventListener("blur", () => this.restorePageInput());
        pageNumberInput.addEventListener("keydown", event =>
        {
            if (this.handlePageInput(event)) {
                onPageChanged();
            }
        });

        pageControlsHtml.previousButton.addEventListener("click", () =>
        {
            this.changePage(this.pageIndex - 1);
            onPageChanged();
        });
        pageControlsHtml.nextButton.addEventListener("click", () =>
        {
            this.changePage(this.pageIndex + 1);
            onPageChanged();
        });
    }

    handlePageInput(event)
    {
        if (event.isComposing || event.keyCode === 229) {
            return false;
        }
    
        const pageNumberInput = this.pageControlsHtml.pageNumberInput;
    
        if (event.key === "Escape") {
            event.preventDefault();
            this.restorePageInput();
            pageNumberInput.select();
            return false;
        }
    
        if (event.key !== "Enter") {
            return false;
        }
    
        event.preventDefault();
        if (event.repeat) {
            return false;
        }
    
        const pageText = pageNumberInput.value.trim();
        let pageNumber = NaN;
        if (/^\d+$/.test(pageText)) {
            pageNumber = Number(pageText);
        }
    
        if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > this.pagesData.count) {
            pageNumberInput.classList.add("is-invalid");
            return false;
        }

        if (pageNumber - 1 === this.pageIndex) {
            this.restorePageInput();
            return false;
        }

        return this.changePage(pageNumber - 1);
    }

    restorePageInput()
    {
        const pageNumberInput = this.pageControlsHtml.pageNumberInput;
        const pageNumber = String(this.pageIndex + 1);
        pageNumberInput.value = pageNumber;
        pageNumberInput.defaultValue = pageNumber; // Current page number, separate from the input draft.
        pageNumberInput.classList.remove("is-invalid");
    }


    measureSize()
    {
        const window = this.VariableWindowHtml.window;
        this.width = window.offsetWidth;
        this.height = window.offsetHeight;
    }

    findValueBlockStartingAt(address)
    {
        for (const valueBlock of this.VariableWindowHtml.byteGrid.querySelectorAll(".value-block")) {
            if (BigInt(valueBlock.dataset.address) === address) {
                return valueBlock;
            }
        }
    
        return undefined;
    }

    findValueBlockContaining(address)
    {
        for (const valueBlock of this.VariableWindowHtml.byteGrid.querySelectorAll(".value-block")) {
            const blockAddress = BigInt(valueBlock.dataset.address);
            if (containsAddress(blockAddress, valueBlock.dataset.byteSize, address)) {
                return valueBlock;
            }
        }
    
        return undefined;
    }

    updateFollowButtons(targetsByAddress)
    {
        for (const button of this.VariableWindowHtml.byteGrid.querySelectorAll(".follow-pointer")) {
            button.disabled = !targetsByAddress.has(button.dataset.pointerAddress);
        }
    }
}

/** Read the CSS dimensions used for layout calculations. */
function readGridMetrics()
{
    const rootStyle = getComputedStyle(document.documentElement);

    return {
        headingHeight: parseFloat(rootStyle.getPropertyValue("--group-heading-height")),    //36
        byteRowHeight: parseFloat(rootStyle.getPropertyValue("--byte-row-height")),     //52
        groupGapHeight: parseFloat(rootStyle.getPropertyValue("--group-gap-height")),   //10
        infoColumnCount: parseInt(rootStyle.getPropertyValue("--info-column-count"), 10)    //4
    };
}
