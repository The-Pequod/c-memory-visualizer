export function createPointerRoute(sourceBounds, targetBounds, sourceY, targetY, isSelfConnection)
{
    const windowsOverlapHorizontally = sourceBounds.left < targetBounds.right
        && sourceBounds.right > targetBounds.left;

    let sourceSide;
    let targetSide;
    if (isSelfConnection) {
        sourceSide = 1;
        targetSide = 1;
    }
    else if (windowsOverlapHorizontally) {
        const leftDistance = Math.abs(sourceBounds.left - targetBounds.left);
        const rightDistance = Math.abs(sourceBounds.right - targetBounds.right);
        sourceSide = leftDistance <= rightDistance ? -1 : 1;
        targetSide = sourceSide;
    }
    else {
        sourceSide = sourceBounds.right <= targetBounds.left ? 1 : -1;
        targetSide = -sourceSide;
    }

    let startX = sourceBounds.left;
    if (sourceSide === 1) {
        startX = sourceBounds.right;
    }
    let endX = targetBounds.left;
    if (targetSide === 1) {
        endX = targetBounds.right;
    }

    const start = {
        x: startX,
        y: sourceY
    };
    const end = {
        x: endX + targetSide * 8,
        y: targetY
    };

    const horizontalDistance = end.x - start.x;
    const verticalDistance = end.y - start.y;
    const totalDistance = Math.hypot(horizontalDistance, verticalDistance);
    const targetControlDistance = Math.max(32, Math.min(160, totalDistance * 0.35));

    let firstControlX;
    if (isSelfConnection || windowsOverlapHorizontally) {
        const outsideDistance = Math.max(44, Math.min(160, Math.abs(verticalDistance) * 0.2));
        firstControlX = sourceSide === -1
            ? Math.min(sourceBounds.left, targetBounds.left) - outsideDistance
            : Math.max(sourceBounds.right, targetBounds.right) + outsideDistance;
    }
    else {
        const sourceControlDistance = Math.max(32, Math.min(160, Math.abs(horizontalDistance) * 0.5));
        firstControlX = start.x + sourceSide * sourceControlDistance;
    }

    let firstControlY = start.y;
    if (isSelfConnection) {
        firstControlY -= 28;
    }

    const firstControl = { x: firstControlX, y: firstControlY };
    const secondControl = { x: end.x + targetSide * targetControlDistance, y: end.y };
    const path = `M ${start.x} ${start.y} C ${firstControl.x} ${firstControl.y}, `
        + `${secondControl.x} ${secondControl.y}, ${end.x} ${end.y}`;

    return { path, start };
}

