import { getFunctionNameFromKey } from "./variable-and-heap-map.js";
import { findWorkspaceHtml } from "./webview-elements.js";
import { createHeapWindowData } from "./heap-view.js";
import { PointerConnectionManager } from "./pointer-connections/pointer-connection-manager.js";
import { VariableWindow } from "./variable-window/variable-window.js";

export class WorkspaceManager
{
    constructor()
    {
        // --- Fields ---
        this.workspaceHtml = findWorkspaceHtml();

        this.variableAndHeapMap = new Map();
        this.rdataPreviewMap = new Map();
        this.pointerTargetMap = new Map(); 
        this.openWindowMap = new Map();

        this.updateAddedLabels = undefined; // Stores a callback that calls SearchManager.updateAddedLabels.

        this.pointerConnectionManager = new PointerConnectionManager(
            this.openWindowMap, this.workspaceHtml.workspacePlane, this.workspaceHtml.linkPaths
        );

        this.workspaceSize = { width: 4096, height: 4096 };
        this.zoom = 1; // Workspace scale: 1 is 100%, with a range of 0.25 to 2.
        this.activePan = undefined;
        this.activeWindowDrag = undefined;
        this.nextWindowZIndex = 2; // Starts above the pointer connection layer (z-index 1).

        // --- Event registration ---
        this.workspaceHtml.closeAllButton.addEventListener("click", () => this.closeAllVariableWindows());

        this.workspaceHtml.workspaceViewport.addEventListener("pointerdown", event => // Fires when a mouse button is pressed while no other button is held.
        {
            if (event.button === 2) {
                this.startPan(event.clientX, event.clientY, event.pointerId);
            }
        });
        this.workspaceHtml.workspaceViewport.addEventListener("contextmenu", event => event.preventDefault()); // Fires when a context menu is requested by mouse or keyboard.
        this.workspaceHtml.workspaceViewport.addEventListener("pointermove", event => // Fires on cursor movement, additional button presses, or partial button releases.
        {
            if (this.activeWindowDrag) {
                if ((event.buttons & 1) !== 0) {
                    this.moveWindowDrag(event.clientX, event.clientY);
                }
                else {
                    this.finishWindowDrag();
                }
            }
            else if (this.activePan) {
                if ((event.buttons & 2) !== 0) {
                    this.movePan(event.clientX, event.clientY);
                }
                else {
                    this.finishPan();
                }
            }
        });
        this.workspaceHtml.workspaceViewport.addEventListener("pointerup", () => // Fires when the last held mouse button is released.
        {
            this.finishWindowDrag();
            this.finishPan();
        });
        this.workspaceHtml.workspaceViewport.addEventListener("pointercancel", () => // Fires when the browser cancels the ongoing pointer input.
        {
            this.finishWindowDrag();
            this.finishPan();
        });
        window.addEventListener("blur", () => // Fires when the webview document loses focus.
        {
            this.finishWindowDrag();
            this.finishPan();
        });
        this.workspaceHtml.workspaceViewport.addEventListener("wheel", event => // Fires on mouse-wheel or touchpad scroll input.
        {
            if (event.ctrlKey) {
                event.preventDefault();
                const delta = Math.max(-240, Math.min(240, event.deltaY));
                const zoomFactor = Math.exp(-delta * 0.0015);
                this.zoomAtPointer(zoomFactor, event.clientX, event.clientY);
            }
        });

        const resizeObserver = new ResizeObserver(() =>
        {
            this.centerWorkspace();
            this.queueConnectionPositions();
        });
        resizeObserver.observe(this.workspaceHtml.workspaceViewport);

        this.updateWorkspaceEmptyState();

        const plane = this.workspaceHtml.workspacePlane;
        const surface = this.workspaceHtml.workspaceSurface;
        plane.style.width = this.workspaceSize.width + "px";
        plane.style.height = this.workspaceSize.height + "px";
        surface.style.width = this.workspaceSize.width + "px";
        surface.style.height = this.workspaceSize.height + "px";
        this.centerWorkspace();
    }

    updateOpenWindows()
    {
        for (const [variableKey, managedWindow] of this.openWindowMap) {
            const variableWindow = managedWindow.variableWindow;
            const windowData = this.getWindowData(variableKey);
            if (!windowData) {
                this.removeVariableWindow(variableKey);
                this.updateAddedLabels(variableKey, false);
                continue;
            }

            this.fillVariableWindow(variableWindow, windowData);
            variableWindow.measureSize();
            this.moveVariableWindow(variableWindow, managedWindow.position.x, managedWindow.position.y);
        }

        this.pointerConnectionManager.synchronizeConnections(this.pointerTargetMap);
        this.updateWorkspaceEmptyState();
    }


    openVariableWindow(variableKey, targetAddress)
    {
        const managedWindow = this.openWindowMap.get(variableKey);
        let variableWindow;
        if (managedWindow) {
            variableWindow = managedWindow.variableWindow;
            if (targetAddress !== undefined && variableWindow.changePageToAddress(targetAddress)) {
                this.updateFollowButtonsAndConnections(variableWindow);
            }
        }
        else {
            const windowData = this.getWindowData(variableKey);
            variableWindow = this.createVariableWindow(variableKey, windowData, targetAddress);
            const startPosition = this.findWindowPosition(variableWindow);
            if (!startPosition) {
                variableWindow.VariableWindowHtml.window.remove();
                return;
            }

            this.openWindowMap.set(variableKey, {
                variableWindow,
                position: { x: startPosition.x, y: startPosition.y }
            });
            this.updateWorkspaceEmptyState();
            this.moveVariableWindow(variableWindow, startPosition.x, startPosition.y);
            variableWindow.VariableWindowHtml.window.style.visibility = "";

            this.pointerConnectionManager.synchronizeConnections(this.pointerTargetMap);
            this.updateAddedLabels(variableKey, true);
        }

        this.bringWindowToFront(variableWindow);
        let scrollTarget = variableWindow.VariableWindowHtml.window;
        let verticalAlignment = "start";
        if (targetAddress !== undefined) {
            scrollTarget = variableWindow.findValueBlockContaining(targetAddress) ?? scrollTarget;
            verticalAlignment = "center";
        }

        scrollTarget.scrollIntoView({ block: verticalAlignment, inline: "center" });
        return variableWindow;
    }

    getWindowData(variableKey)
    {
        const rootVariable = this.variableAndHeapMap.get(variableKey);
        if (rootVariable) {
            return rootVariable.memoryRegion === "heap" ? createHeapWindowData(rootVariable) : rootVariable;
        }

        const previewBytes = this.rdataPreviewMap.get(variableKey);
        if (previewBytes === undefined) {
            return undefined;
        }

        const [, , address] = JSON.parse(variableKey);
        return {
            address, byteSize: previewBytes.length, memoryRegion: "rdata",
            name: "Memory preview", previewBytes
        };
    }

    createVariableWindow(variableKey, windowData, targetAddress)
    {
        const variableWindow = new VariableWindow(variableKey);
        this.fillVariableWindow(variableWindow, windowData, targetAddress);

        this.workspaceHtml.workspacePlane.appendChild(variableWindow.VariableWindowHtml.window);
        variableWindow.measureSize();
        this.registerWindowEvents(variableWindow);
        return variableWindow;
    }

    fillVariableWindow(variableWindow, windowData, targetAddress)
    {
        const functionName = getFunctionNameFromKey(variableWindow.variableKey);
        variableWindow.setWindowContents(windowData, functionName, targetAddress,
            () => this.updateFollowButtonsAndConnections(variableWindow));
        variableWindow.updateFollowButtons(this.pointerTargetMap);
    }

    registerWindowEvents(variableWindow)
    {
        const html = variableWindow.VariableWindowHtml;
        html.closeButton.addEventListener("click", () => this.closeVariableWindow(variableWindow.variableKey));

        html.header.addEventListener("pointerdown", event =>
        {
            if (event.button === 0 && !event.target.closest(".window-close")) {
                event.preventDefault();
                this.startWindowDrag(variableWindow, event.clientX, event.clientY, event.pointerId);
            }
        });

        html.byteGrid.addEventListener("click", event =>
        {
            const button = event.target.closest(".follow-pointer");
            if (button) {
                this.followPointer(button.dataset.pointerAddress);
            }
        });

    }


    closeAllVariableWindows()
    {
        for (const variableKey of this.openWindowMap.keys()) {
            this.closeVariableWindow(variableKey);
        }
    }

    closeVariableWindow(variableKey)
    {
        this.removeVariableWindow(variableKey);
        this.updateWorkspaceEmptyState();
        this.queueConnectionPositions();
        this.updateAddedLabels(variableKey, false);
    }

    removeVariableWindow(variableKey)
    {
        const variableWindow = this.openWindowMap.get(variableKey).variableWindow;
        if (this.activeWindowDrag?.variableWindow === variableWindow) {
            this.finishWindowDrag();
        }

        variableWindow.VariableWindowHtml.window.remove();
        this.openWindowMap.delete(variableKey);
        this.pointerConnectionManager.removeConnections(variableKey);
    }

    updateWorkspaceEmptyState()
    {
        const hasWindows = this.openWindowMap.size > 0;
        this.workspaceHtml.closeAllButton.disabled = !hasWindows;
        this.workspaceHtml.workspaceEmpty.hidden = hasWindows;
    }


    findWindowPosition(variableWindow)
    {
        const workspaceBounds = this.workspaceSize;
        const viewportWidth = this.workspaceHtml.workspaceViewport.clientWidth / this.zoom;
        const visibleWidth = Math.min(workspaceBounds.width, viewportWidth);
        let position = this.findPositionInArea(variableWindow, visibleWidth, workspaceBounds.height);

        if (position) {
            return position;
        }

        // Search the full workspace when the viewport has no available space.
        if (visibleWidth < workspaceBounds.width) {
            position = this.findPositionInArea(variableWindow, workspaceBounds.width, workspaceBounds.height);
            if (position) {
                return position;
            }
        }
    }

    findPositionInArea(variableWindow, availableWidth, availableHeight)
    {
        const windowWidth = variableWindow.width;
        const windowHeight = variableWindow.height;
        if (windowWidth + 32 > availableWidth) {
            return;
        }

        let rowTop = 20;

        while (rowTop + windowHeight <= availableHeight - 12) {
            let nextRowTop = rowTop;

            for (let columnLeft = 20; columnLeft + windowWidth <= availableWidth - 12; columnLeft += windowWidth + 48) {
                let overlapsExistingWindow = false;

                for (const managedWindow of this.openWindowMap.values()) {
                    const existingWindow = managedWindow.variableWindow;
                    const existingPosition = managedWindow.position;
                    const overlapsHorizontally = columnLeft < existingPosition.x + existingWindow.width + 24
                        && columnLeft + windowWidth + 24 > existingPosition.x;
                    const overlapsVertically = rowTop < existingPosition.y + existingWindow.height + 24
                        && rowTop + windowHeight + 24 > existingPosition.y;

                    if (overlapsHorizontally && overlapsVertically) {
                        overlapsExistingWindow = true;
                        nextRowTop = Math.max(nextRowTop, existingPosition.y + existingWindow.height + 32);
                    }
                }

                if (!overlapsExistingWindow) {
                    return { x: columnLeft, y: rowTop };
                }
            }

            rowTop = nextRowTop;
        }
    }

    startWindowDrag(variableWindow, clientX, clientY, pointerId)
    {
        const workspaceCursorPosition = this.toWorkspaceCoordinates(clientX, clientY);
        const windowPosition = this.openWindowMap.get(variableWindow.variableKey).position;
        this.activeWindowDrag = {
            variableWindow,
            offsetX: workspaceCursorPosition.x - windowPosition.x,
            offsetY: workspaceCursorPosition.y - windowPosition.y
        };

        this.bringWindowToFront(variableWindow);
        variableWindow.VariableWindowHtml.header.setPointerCapture(pointerId);
    }

    moveWindowDrag(clientX, clientY)
    {
        const activeDrag = this.activeWindowDrag;
        const workspaceCursorPosition = this.toWorkspaceCoordinates(clientX, clientY);
        const nextX = workspaceCursorPosition.x - activeDrag.offsetX;
        const nextY = workspaceCursorPosition.y - activeDrag.offsetY;
        this.moveVariableWindow(activeDrag.variableWindow, nextX, nextY);
    }

    moveVariableWindow(variableWindow, x, y)
    {
        const position = this.openWindowMap.get(variableWindow.variableKey).position;
        position.x = Math.max(12, Math.min(this.workspaceSize.width - variableWindow.width - 12, x));
        position.y = Math.max(12, Math.min(this.workspaceSize.height - variableWindow.height - 12, y));

        const window = variableWindow.VariableWindowHtml.window;
        window.style.left = position.x + "px";
        window.style.top = position.y + "px";
        this.queueConnectionPositions();
    }

    bringWindowToFront(variableWindow)
    {
        variableWindow.VariableWindowHtml.window.style.zIndex = String(this.nextWindowZIndex);
        ++this.nextWindowZIndex;
    }

    finishWindowDrag()
    {
        this.activeWindowDrag = undefined;
    }


    followPointer(pointerAddress)
    {
        const { targetKey, targetAddress } = this.pointerTargetMap.get(pointerAddress);
        this.openVariableWindow(targetKey, BigInt(targetAddress));
    }

    updateFollowButtonsAndConnections(variableWindow)
    {
        variableWindow.updateFollowButtons(this.pointerTargetMap);
        this.pointerConnectionManager.synchronizeConnections(this.pointerTargetMap);
        this.queueConnectionPositions();
    }

    queueConnectionPositions()
    {
        requestAnimationFrame(() =>
        {
            this.pointerConnectionManager.updatePositions(this.zoom);
        });
    }


    startPan(clientX, clientY, pointerId)
    {
        this.activePan = {
            pointerId,
            previousClientX: clientX,
            previousClientY: clientY
        };
        this.workspaceHtml.workspaceViewport.classList.add("is-panning");
        this.workspaceHtml.workspaceViewport.setPointerCapture(pointerId);
    }

    movePan(clientX, clientY)
    {
        const pan = this.activePan;
        const x = this.workspaceHtml.workspaceViewport.scrollLeft - (clientX - pan.previousClientX);
        const y = this.workspaceHtml.workspaceViewport.scrollTop - (clientY - pan.previousClientY);
        pan.previousClientX = clientX;
        pan.previousClientY = clientY;
        this.scrollTo(x, y);
    }

    finishPan()
    {
        if (!this.activePan) {
            return;
        }

        const pointerId = this.activePan.pointerId;
        this.activePan = undefined;
        this.workspaceHtml.workspaceViewport.classList.remove("is-panning");
        if (this.workspaceHtml.workspaceViewport.hasPointerCapture(pointerId)) {
            this.workspaceHtml.workspaceViewport.releasePointerCapture(pointerId);
        }
    }

    zoomAtPointer(zoomFactor, clientX, clientY)
    {
        const nextZoom = Math.max(0.25, Math.min(2, this.zoom * zoomFactor));
        if (Math.abs(nextZoom - this.zoom) < 0.000001) {
            return;
        }

        this.finishWindowDrag();
        this.finishPan();
        const bounds = this.workspaceHtml.workspaceViewport.getBoundingClientRect();
        const pointerX = clientX - bounds.left - this.workspaceHtml.workspaceViewport.clientLeft;
        const pointerY = clientY - bounds.top - this.workspaceHtml.workspaceViewport.clientTop;
        const anchor = this.toWorkspaceCoordinates(clientX, clientY);
        this.zoom = nextZoom;
        this.workspaceHtml.workspacePlane.style.transform = "scale(" + this.zoom + ")";
        this.workspaceHtml.workspaceSurface.style.width = Math.ceil(this.workspaceSize.width * this.zoom) + "px";
        this.workspaceHtml.workspaceSurface.style.height = Math.ceil(this.workspaceSize.height * this.zoom) + "px";
        const centerMargin = this.centerWorkspace();
        this.scrollTo(anchor.x * nextZoom + centerMargin.x - pointerX, anchor.y * nextZoom + centerMargin.y - pointerY);
        this.pointerConnectionManager.updatePositions(this.zoom);
    }

    centerWorkspace()
    {
        const viewport = this.workspaceHtml.workspaceViewport;
        const centerMargin = {
            x: Math.max(0, (viewport.clientWidth - this.workspaceSize.width * this.zoom) / 2),
            y: Math.max(0, (viewport.clientHeight - this.workspaceSize.height * this.zoom) / 2)
        };
        this.workspaceHtml.workspacePlane.style.left = centerMargin.x + "px";
        this.workspaceHtml.workspacePlane.style.top = centerMargin.y + "px";
        return centerMargin;
    }

    toWorkspaceCoordinates(clientX, clientY)
    {
        const workspaceRect = this.workspaceHtml.workspacePlane.getBoundingClientRect();
        return { x: (clientX - workspaceRect.left) / this.zoom, y: (clientY - workspaceRect.top) / this.zoom };
    }

    scrollTo(x, y)
    {
        const maximumX = Math.max(0, this.workspaceHtml.workspaceViewport.scrollWidth - this.workspaceHtml.workspaceViewport.clientWidth);
        const maximumY = Math.max(0, this.workspaceHtml.workspaceViewport.scrollHeight - this.workspaceHtml.workspaceViewport.clientHeight);
        this.workspaceHtml.workspaceViewport.scrollLeft = Math.max(0, Math.min(maximumX, x));
        this.workspaceHtml.workspaceViewport.scrollTop = Math.max(0, Math.min(maximumY, y));
    }
}
