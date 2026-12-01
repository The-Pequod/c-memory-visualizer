export function createPointerRoute(sourceBounds, targetBounds, sourceY, targetY, isSelfConnection)
{
    const sourceCenter = (sourceBounds.left + sourceBounds.right) / 2;
    const targetCenter = (targetBounds.left + targetBounds.right) / 2;
    const targetIsToRight = targetCenter >= sourceCenter;
    const windowsOverlapHorizontally = !isSelfConnection
        && sourceBounds.left < targetBounds.right
        && sourceBounds.right > targetBounds.left;

    let sourceSide = -1;
    if (targetIsToRight || isSelfConnection || windowsOverlapHorizontally) {
        sourceSide = 1;
    }

    let targetSide = -1;
    if (isSelfConnection || windowsOverlapHorizontally || sourceSide === -1) {
        targetSide = 1;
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
        firstControlX = Math.max(sourceBounds.right, targetBounds.right) + outsideDistance;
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

