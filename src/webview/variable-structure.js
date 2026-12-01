export function containsAddress(startAddress, byteSize, targetAddress)
{
    const endAddress = startAddress + BigInt(byteSize);
    return targetAddress >= startAddress && targetAddress < endAddress;
}

export function isCompositeArray(variable)
{
    if (!variable.elements?.length) {
        return false;
    }
    if (!arrayShapes.has(variable.elements)) {
        arrayShapes.set(variable.elements, variable.elements.some(element =>
            element.members !== undefined || element.elements !== undefined));
    }
    return arrayShapes.get(variable.elements);
}

const arrayShapes = new WeakMap();

export function getVariablePath(variable, parents)
{
    let path = "";
    const chain = [...parents, variable];
    for (let index = 1; index < chain.length; ++index) {
        const parent = chain[index - 1];
        const child = chain[index];
        if (parent.elements?.length && child) {
            const elementIndex = getElementIndex(parent, child) + (parent.firstElementIndex ?? 0);
            path += "[" + elementIndex + "]";
        }
        else {
            const name = child?.name ?? "padding";
            path += path ? "." + name : name;
        }
    }
    return path || chain[0].name || "";
}

export function getElementIndex(parent, element)
{
    if (element.address !== undefined && parent.address !== undefined) {
        const offset = Number(BigInt(element.address) - BigInt(parent.address));
        return offset / (parent.byteSize / parent.elements.length);
    }
    return parent.elements.indexOf(element);
}

/** Remove the outermost array dimension, yielding int[3] for int[2][3]. */
export function getElementType(arrayType)
{
    const typeText = arrayType || "";
    let templateDepth = 0;

    for (let characterIndex = 0; characterIndex < typeText.length; ++characterIndex) {

        const character = typeText[characterIndex];

        if (character === "<") {
            ++templateDepth;
        }
        else if (character === ">") {
            templateDepth = Math.max(0, templateDepth - 1);
        }
        else if (character === "[" && templateDepth === 0) {
            const closingBracket = typeText.indexOf("]", characterIndex);

            if (closingBracket >= 0) {
                const typePrefix = typeText.slice(0, characterIndex);
                const remainingDimensions = typeText.slice(closingBracket + 1);
                return (typePrefix + remainingDimensions).trim();
            }
        }
    }

    return typeText.trim();
}
