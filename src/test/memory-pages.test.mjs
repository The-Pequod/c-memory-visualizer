import assert from "node:assert/strict";
import { test } from "node:test";
import { createHeapWindowData } from "../webview/heap-view.js";
import { createPointerTargetMap, createRdataPreviewMap } from "../webview/pointer-targets.js";
import { createVariableAndHeapMap } from "../webview/variable-and-heap-map.js";
import { createWindowPages } from "../webview/variable-window/window-pages.js";
import { arrangePageRow } from "../webview/variable-window/page-row-layout.js";
import { WorkspaceManager } from "../webview/workspace-manager.js";

const grid = { byteRowHeight: 20 };

function pageValues(pages, index)
{
    return pages.getPage(index).flatMap(({ row }) => row.values.map(cell => cell.variable.value));
}

test("character preview cells keep one byte per address across rows and pages", () =>
{
    const bytes = [...Array(63).fill(65), 0xc3, 0xa9, 10, 39, 92, 0];
    const pages = createWindowPages({ address: "0x100", byteSize: bytes.length, previewBytes: bytes }, grid);
    assert.equal(pageValues(pages, 0).length, 64);
    assert.equal(pageValues(pages, 0).at(-1), "'\\xc3'");
    assert.deepEqual(pageValues(pages, 1), ["'\\xa9'", "'\\n'", "'\\''", "'\\\\'", "'\\0'"]);
    for (let index = 0; index < pages.count; ++index) {
        for (const { row } of pages.getPage(index)) {
            row.values.forEach((cell, column) =>
            {
                assert.equal(cell.byteOffset, column);
                assert.equal(cell.byteSize, 1);
                assert.equal(cell.variable.address, row.address + BigInt(column));
            });
        }
    }
    assert.deepEqual(pages.getAddressRowPosition(0x144n), { pageIndex: 1, rowCenter: 10 });
});

test("read-only previews use current bytes and connect only the pointer that supplied them", () =>
{
    const hello = { address: "0x10", byteSize: 8, targetAddress: "0x100", targetPreviewBytes: [104, 101, 108, 108, 111, 0] };
    const tail = { address: "0x18", byteSize: 8, targetAddress: "0x101", targetPreviewBytes: [101, 108, 108, 111, 0] };
    const other = { address: "0x20", byteSize: 8, type: "int *", targetAddress: "0x0000000000000102" };
    const sameAddress = { address: "0x28", byteSize: 8, type: "int *", targetAddress: "0x100" };
    const variables = new Map([["hello", hello], ["tail", tail], ["other", other], ["sameAddress", sameAddress]]);
    const before = createRdataPreviewMap(variables);
    const targets = createPointerTargetMap(variables, before);
    const helloKey = targets.get("0x10").targetKey;
    assert.equal(helloKey, '[null,null,"0x100"]');
    assert.deepEqual(before.get(helloKey), hello.targetPreviewBytes);
    const workspace = Object.create(WorkspaceManager.prototype);
    workspace.variableAndHeapMap = variables;
    workspace.rdataPreviewMap = before;
    const windowData = workspace.getWindowData(helloKey);
    assert.deepEqual(windowData, {
        address: "0x100", byteSize: 6, memoryRegion: "rdata",
        previewBytes: hello.targetPreviewBytes
    });
    assert.deepEqual(pageValues(createWindowPages(windowData, grid), 0), ["'h'", "'e'", "'l'", "'l'", "'o'", "'\\0'"]);
    assert.deepEqual(targets.get("0x18"), { targetKey: '[null,null,"0x101"]', targetAddress: "0x101" });
    assert.equal(targets.has("0x20"), false);
    assert.equal(targets.has("0x28"), false);

    const newPreview = { ...hello, targetPreviewBytes: [65, 66] };
    const updatedVariables = new Map([["hello", newPreview]]);
    const after = createRdataPreviewMap(updatedVariables);
    assert.equal(createPointerTargetMap(updatedVariables, after).get("0x10").targetKey, helloKey);
    workspace.variableAndHeapMap = updatedVariables;
    workspace.rdataPreviewMap = after;
    const updatedWindowData = workspace.getWindowData(helloKey);
    assert.equal(updatedWindowData.byteSize, 2);
    assert.deepEqual(pageValues(createWindowPages(updatedWindowData, grid), 0), ["'A'", "'B'"]);
    assert.equal(after.size, 1);

    const namedVariable = { name: "array", address: "0x100", byteSize: 8, memoryRegion: "rdata" };
    const variablesWithNamedTarget = new Map([["hello", hello], ["other", other], ["array", namedVariable]]);
    const previews = createRdataPreviewMap(variablesWithNamedTarget);
    const namedTargets = createPointerTargetMap(variablesWithNamedTarget, previews);
    assert.deepEqual(namedTargets.get("0x10"), { targetKey: "array", targetAddress: "0x100" });
    assert.deepEqual(namedTargets.get("0x20"), { targetKey: "array", targetAddress: "0x0000000000000102" });
});

test("snapshot keys include function statics and nonempty heap blocks", () =>
{
    const local = { name: "count", address: "0x10", byteSize: 4, memoryRegion: "stack" };
    const global = { ...local, address: "0x20", memoryRegion: "data" };
    const fileStatic = { ...global, address: "0x24" };
    const functionStatic = { ...global, address: "0x28", functionName: "foo" };
    const heapPointer = { address: "0x100", byteSize: 8, targetAddress: "0x200", targetPreviewBytes: [65, 0] };
    const heap = { address: "0x100", byteSize: 8, memoryRegion: "heap", valueSnapshots: [heapPointer] };
    const emptyHeap = { address: "0x300", byteSize: 0, memoryRegion: "heap" };

    const variables = createVariableAndHeapMap({
        frames: [{ name: "foo", variables: [local] }],
        globals: [global],
        statics: [fileStatic, functionStatic],
        heapBlockSnapshots: [heap, emptyHeap]
    });
    const heapKey = '[null,null,"0x100"]';
    assert.deepEqual([...variables], [
        ['["foo","count","0x10"]', local],
        ['[null,"count","0x20"]', global],
        ['[null,"count","0x24"]', fileStatic],
        ['["foo","count","0x28"]', functionStatic],
        [heapKey, heap]
    ]);

    const previews = createRdataPreviewMap(variables);
    const previewKey = '[null,null,"0x200"]';
    const targets = createPointerTargetMap(variables, previews);
    assert.deepEqual(targets.get("0x100"), { targetKey: previewKey, targetAddress: "0x200" });
    assert.deepEqual(previews.get(previewKey), [65, 0]);
});

test("heap value snapshots preserve 64-bit values across pages", () =>
{
    const start = 0x2000n;
    const valueSnapshots = Array.from({ length: 9 }, (_, index) => ({
        address: "0x" + (start + BigInt(index * 8)).toString(16),
        type: "unsigned long long", byteSize: 8, value: "0"
    }));
    valueSnapshots[0].value = "9223372036854775808";
    valueSnapshots.at(-1).value = "18446744073709551615";
    const block = { address: "0x2000", byteSize: 72, valueSnapshots };

    const typedBlock = createHeapWindowData(block);
    assert.equal("name" in typedBlock, false);
    assert.equal("name" in typedBlock.typedVariable, false);
    assert.equal(typedBlock.type, "unsigned long long × 9");
    const pages = createWindowPages(typedBlock, grid);
    assert.equal(pageValues(pages, 0)[0], "9223372036854775808");
    assert.equal(pages.findAddressPage(start + 64n), 1);
    assert.deepEqual(pageValues(pages, 1), ["18446744073709551615"]);

    const raw = createWindowPages(createHeapWindowData({ address: "0x3000", byteSize: 4, rawBytes: [65, 66, 67, 68] }), grid);
    assert.deepEqual(pageValues(raw, 0), [65, 66, 67, 68]);
});

test("a heap block smaller than its pointee shows one unknown value across the allocated bytes", () =>
{
    const block = createHeapWindowData({ address: "0x1000", byteSize: 2, valueSnapshots: [] });
    const pages = createWindowPages(block, grid);
    assert.equal(block.type, "");
    assert.deepEqual(pageValues(pages, 0), ["?"]);
    const [cell] = pages.getPage(0)[0].row.values;
    assert.equal(cell.byteOffset, 0);
    assert.equal(cell.byteSize, 2);
});

test("typed heap pages and address positions use value snapshots", () =>
{
    const start = 0x2000n;
    let byteReads = 0;
    const rawBytes = new Proxy(new Array(132).fill(0), {
        get(buffer, key)
        {
            if (typeof key === "string" && /^\d+$/.test(key)) {
                ++byteReads;
            }
            return buffer[key];
        }
    });
    const valueSnapshots = Array.from({ length: 33 }, (_, index) => ({
        address: "0x" + (start + BigInt(index * 4)).toString(16), type: "int", byteSize: 4, value: String(index)
    }));
    const block = { address: "0x2000", byteSize: 132, rawBytes, valueSnapshots };
    const pages = createWindowPages(createHeapWindowData(block), grid);

    assert.deepEqual(pages.getAddressRowPosition(start), { pageIndex: 0, rowCenter: 10 });
    assert.deepEqual(pages.getAddressRowPosition(start + 64n), { pageIndex: 1, rowCenter: 10 });
    assert.deepEqual(pages.getAddressRowPosition(start + 72n), { pageIndex: 1, rowCenter: 30 });
    assert.deepEqual(pages.getAddressRowPosition(start + 128n), { pageIndex: 2, rowCenter: 10 });
    assert.equal(byteReads, 0);

    assert.deepEqual(pageValues(pages, 1), valueSnapshots.slice(16, 32).map(snapshot => snapshot.value));
    assert.equal(byteReads, 0);
});

function pageHeadings(pages, index)
{
    const scopes = new Map();
    const headings = [];
    let previousRow;
    let displayRow = 0;
    for (const { row } of pages.getPage(index)) {
        const layout = arrangePageRow(row, previousRow, scopes, displayRow + 1);
        if (layout.heading) {
            headings.push(layout.heading.path);
        }
        previousRow = row;
        displayRow = layout.displayRow;
    }
    return headings;
}

test("nested structure headings use one relative path and restore the parent at the next member", () =>
{
    const address = "0x100";
    const members = [
        { name: "height", address, byteSize: 8, type: "double", value: "170" },
        { name: "weight", address: "0x108", byteSize: 8, type: "double", value: "50" }
    ];
    const body = { name: "body", address, byteSize: 16, type: "Body", members };
    const age = { name: "age", address: "0x110", byteSize: 4, type: "int", value: "22" };
    const privacy = { name: "p_info", address, byteSize: 24, type: "Privacy", members: [body, age] };
    const student = { name: "kim", address, byteSize: 24, type: "Student", members: [privacy] };
    const metrics = { byteRowHeight: 52, headingHeight: 36, groupGapHeight: 10 };
    const pages = createWindowPages(student, metrics);
    assert.deepEqual(pageHeadings(pages, 0), ["p_info.body", "p_info"]);
    assert.deepEqual(pages.getAddressRowPosition(0x110n), { pageIndex: 0, rowCenter: 212 });
    assert.equal(pages.height, 290);
});

test("each page of a structure array restores the indexed member path", () =>
{
    const address = "0x100";
    const elements = Array.from({ length: 3 }, (_, index) =>
    {
        const start = 0x100 + index * 80;
        const members = Array.from({ length: 10 }, (_, field) => ({
            name: "v" + field, address: "0x" + (start + field * 8).toString(16),
            byteSize: 8, type: "double", value: String(field)
        }));
        const body = { name: "body", address: members[0].address, byteSize: 80, type: "Body", members };
        return { address: body.address, byteSize: 80, type: "Entry", members: [body] };
    });
    const entries = { name: "records", address, byteSize: 240, type: "Entry[3]", elements };
    const variable = { name: "team", address, byteSize: 240, type: "Team", members: [entries] };
    const pages = createWindowPages(variable, { byteRowHeight: 52, headingHeight: 36, groupGapHeight: 10 });
    for (let index = 0; index < pages.count; ++index) {
        const rows = pages.getPage(index);
        const paths = rows.map(({ row }) => "records[" + ((row.address - 0x100n) / 80n) + "].body");
        assert.deepEqual(pageHeadings(pages, index), [...new Set(paths)]);
        assert.deepEqual(pages.getAddressRowPosition(rows[0].row.address), { pageIndex: index, rowCenter: 62 });
    }
    assert.ok(pages.count > 3);
});

