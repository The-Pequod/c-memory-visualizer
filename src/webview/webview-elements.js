export function findSearchHtml()
{
    return {
        searchInput: document.getElementById("variable-search"),
        searchResults: document.getElementById("variable-results")
    };
}

export function findWorkspaceHtml()
{
    return {
        workspaceViewport: document.getElementById("workspace-viewport"),
        workspacePlane: document.getElementById("workspace-plane"),
        workspaceSurface: document.getElementById("workspace-surface"),
        linkPaths: document.getElementById("pointer-paths"),
        closeAllButton: document.getElementById("close-all"),
        workspaceEmpty: document.getElementById("workspace-empty")
    };
}

export function createHtmlElement(tagName, className, textContent)
{
    const htmlElement = document.createElement(tagName);

    if (className) {
        htmlElement.className = className;
    }
    if (textContent !== undefined) {
        htmlElement.textContent = textContent;
    }

    return htmlElement;
}

const memoryRegionLabels = {
    heap: "Heap",
    stack: "Stack",
    data: "Data",
    rdata: "Read-only",
    unknown: "Unknown"
};

export function describeVariableLocation(memoryRegion, context)
{
    const regionName = getMemoryRegionDisplayName(memoryRegion);
    return context ? regionName + " · " + context : regionName;
}

export function getMemoryRegionDisplayName(memoryRegion)
{
    return memoryRegionLabels[memoryRegion];
}
