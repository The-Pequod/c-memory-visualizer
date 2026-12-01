import { createVariableAndHeapMap } from "./variable-and-heap-map.js";
import { SearchManager } from "./search-manager.js";
import { WorkspaceManager } from "./workspace-manager.js";
import { createPointerTargetMap, createRdataPreviewMap } from "./pointer-targets.js";

const workspaceManager = new WorkspaceManager(); // Manage variable windows and workspace interactions.
const searchManager = new SearchManager( // Manage the search input and result list.
    variableKey => workspaceManager.openVariableWindow(variableKey)
);

workspaceManager.updateAddedLabels = (variableKey, isOpen) => // Reflect window state in the matching Added label.
    searchManager.updateAddedLabels(variableKey, isOpen);

const webviewLoadId = Number(document.documentElement.dataset.webviewLoadId);

window.addEventListener("message", receiveAndDisplaySnapshot); // Handle snapshots sent by the extension.

acquireVsCodeApi().postMessage({ // Tell the extension this document can receive snapshots.
    type: "ready",
    webviewLoadId
});

function receiveAndDisplaySnapshot(event)
{
    const { memorySnapshot } = event.data;
    
    const variableAndHeapMap = createVariableAndHeapMap(memorySnapshot);    // Index the snapshot for variable search and display in memory windows.
    
    searchManager.variableMap = new Map(
        [...variableAndHeapMap].filter(([, variable]) => variable.name)
    );
    workspaceManager.variableAndHeapMap = variableAndHeapMap;
    workspaceManager.rdataPreviewMap = createRdataPreviewMap(variableAndHeapMap);
    workspaceManager.pointerTargetMap = createPointerTargetMap(
        variableAndHeapMap, workspaceManager.rdataPreviewMap
    );

    searchManager.updateSearchResults();
    workspaceManager.updateOpenWindows();

    document.getElementById("memory-view").hidden = false;  // Show the memory view.
}