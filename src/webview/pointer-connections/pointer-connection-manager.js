import { createPointerRoute } from "./pointer-routing.js";

export class PointerConnectionManager
{
    constructor(openWindowMap, workspacePlane, linkPaths)
    {
        this.openWindowMap = openWindowMap;
        this.workspacePlane = workspacePlane;
        this.linkPaths = linkPaths;

        this.pointerConnectionMap = new Map();
    }

    synchronizeConnections(pointerTargetMap)
    {
        const wantedConnections = new Set();
        for (const [sourceKey, { variableWindow }] of this.openWindowMap) {
            const followButtons = variableWindow.VariableWindowHtml.byteGrid.querySelectorAll(".follow-pointer");
            for (const button of followButtons) {
                const pointerAddress = button.dataset.pointerAddress;
                const pointerTarget = pointerTargetMap.get(pointerAddress);
                if (pointerTarget === undefined || !this.openWindowMap.has(pointerTarget.targetKey)) {
                    continue;
                }

                const { targetKey, targetAddress } = pointerTarget;
                const connectionKey = JSON.stringify([sourceKey, pointerAddress]);
                const connectionInfo = {
                    source: { variableKey: sourceKey, address: pointerAddress },
                    target: { variableKey: targetKey, address: targetAddress }
                };
                wantedConnections.add(connectionKey);

                let pointerConnection = this.pointerConnectionMap.get(connectionKey);
                if (pointerConnection) {
                    pointerConnection.updateInfo(connectionInfo);
                }
                else {
                    pointerConnection = new PointerConnection(connectionInfo);
                    this.pointerConnectionMap.set(connectionKey, pointerConnection);
                    this.linkPaths.appendChild(pointerConnection.svg.group);
                }
            }
        }

        for (const connectionKey of this.pointerConnectionMap.keys()) {
            if (!wantedConnections.has(connectionKey)) {
                this.removeConnection(connectionKey);
            }
        }
    }

    removeConnections(variableKey)
    {
        for (const [connectionKey, pointerConnection] of this.pointerConnectionMap) {
            if (pointerConnection.source.variableKey === variableKey || pointerConnection.target.variableKey === variableKey) {
                this.removeConnection(connectionKey);
            }
        }
    }

    removeConnection(connectionKey)
    {
        const pointerConnection = this.pointerConnectionMap.get(connectionKey);
        pointerConnection.svg.group.remove();
        this.pointerConnectionMap.delete(connectionKey);
    }

    updatePositions(zoom)
    {
        const planeBounds = this.workspacePlane.getBoundingClientRect();
        for (const pointerConnection of this.pointerConnectionMap.values()) {
            const sourceWindow = this.openWindowMap.get(pointerConnection.source.variableKey).variableWindow;
            const targetWindow = this.openWindowMap.get(pointerConnection.target.variableKey).variableWindow;
            const sourceElement = sourceWindow.findValueBlockStartingAt(BigInt(pointerConnection.source.address));

            const isVisible = Boolean(sourceElement);
            pointerConnection.svg.group.style.display = isVisible ? "" : "none";
            if (!isVisible) {
                continue;
            }

            const sourceBounds = sourceWindow.VariableWindowHtml.window.getBoundingClientRect();
            const targetBounds = targetWindow.VariableWindowHtml.window.getBoundingClientRect();
            const sourceElementBounds = sourceElement.getBoundingClientRect();
            const targetBodyBounds = targetWindow.VariableWindowHtml.byteGrid.querySelector(".grid-body").getBoundingClientRect();
            const targetRowPosition = targetWindow.pagesData.getAddressRowPosition(BigInt(pointerConnection.target.address));
            pointerConnection.svg.path.classList.toggle("is-target-off-page", targetRowPosition.pageIndex !== targetWindow.pageIndex);

            pointerConnection.updatePosition(
                { left: (sourceBounds.left - planeBounds.left) / zoom, right: (sourceBounds.right - planeBounds.left) / zoom },
                { left: (targetBounds.left - planeBounds.left) / zoom, right: (targetBounds.right - planeBounds.left) / zoom },
                (sourceElementBounds.top + sourceElementBounds.height / 2 - planeBounds.top) / zoom,
                (targetBodyBounds.top - planeBounds.top) / zoom + targetRowPosition.rowCenter
            );
        }
    }
}

class PointerConnection
{
    constructor(connectionInfo)
    {
        this.source = connectionInfo.source;
        this.target = connectionInfo.target;

        this.svg = this.createSvg();
    }

    createSvg()
    {
        const namespace = "http://www.w3.org/2000/svg";
        const group = document.createElementNS(namespace, "g");
        group.classList.add("pointer-connection");
        const path = document.createElementNS(namespace, "path");
        path.classList.add("pointer-link");
        path.setAttribute("marker-end", "url(#pointer-arrow)");
        const sourcePort = document.createElementNS(namespace, "circle");
        sourcePort.classList.add("pointer-port");
        sourcePort.setAttribute("r", "3");
        group.append(path, sourcePort);
        return { group, path, sourcePort };
    }

    updateInfo(connectionInfo)
    {
        this.source = connectionInfo.source;
        this.target = connectionInfo.target;
    }

    updatePosition(sourceBounds, targetBounds, sourceY, targetY)
    {
        const route = createPointerRoute(
            sourceBounds, targetBounds, sourceY, targetY, this.source.variableKey === this.target.variableKey
        );
        this.svg.path.setAttribute("d", route.path);
        this.svg.sourcePort.setAttribute("cx", String(route.start.x));
        this.svg.sourcePort.setAttribute("cy", String(route.start.y));
    }
}
