import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import type { VariableSnapshot } from "../snapshot-interfaces";

export async function collectRdataTargetPreviews(variableSnapshot: VariableSnapshot, rdataLow: bigint, rdataHigh: bigint,
    globalAndStaticVariables: readonly VariableSnapshot[], session: DebugSession, signal: AbortSignal): Promise<void>
{
    if (!variableSnapshot.isCharPointer) {
        for (const childSnapshot of variableSnapshot.members ?? variableSnapshot.elements ?? []) {
            if (childSnapshot.isCharPointer || childSnapshot.members?.length || childSnapshot.elements?.length) {
                await collectRdataTargetPreviews(childSnapshot, rdataLow, rdataHigh, globalAndStaticVariables, session, signal);
            }
        }
        return;
    }

    const targetAddress = BigInt(variableSnapshot.targetAddress!);
    if (targetAddress < rdataLow || targetAddress >= rdataHigh) {
        return;
    }

    const hasCollectedTarget = globalAndStaticVariables.some(({ address, byteSize }) =>
    {
        const startAddress = BigInt(address);
        return startAddress <= targetAddress && targetAddress < startAddress + BigInt(byteSize);
    });

    if (hasCollectedTarget) {
        return;
    }

    const bytesToRead = Math.min(256, Number(rdataHigh - targetAddress));

    const base64Data = await readMemoryAsBase64(session, "0x" + targetAddress.toString(16), bytesToRead, signal);
    const decodedBytes = Buffer.from(base64Data, "base64");
    const firstZeroByteIndex = decodedBytes.indexOf(0);
    const previewBytes = firstZeroByteIndex === -1 ? decodedBytes : decodedBytes.subarray(0, firstZeroByteIndex + 1);
    variableSnapshot.targetPreviewBytes = Array.from(previewBytes);
}

export async function readMemoryAsBase64(session: DebugSession, address: string, byteSize: number, signal: AbortSignal): Promise<string>
{
    signal.throwIfAborted();
    const readMemoryArgs: DebugProtocol.ReadMemoryArguments = { memoryReference: address, count: byteSize };
    const readMemoryResponse: DebugProtocol.ReadMemoryResponse["body"] = await session.customRequest("readMemory", readMemoryArgs);
    signal.throwIfAborted();
    return readMemoryResponse?.data ?? "";
}
