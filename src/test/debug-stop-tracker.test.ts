import { strict as assert } from "node:assert";
import { setImmediate as waitForNextTurn } from "node:timers/promises";
import type { DebugProtocol } from "@vscode/debugprotocol";
import type { DebugSession } from "vscode";
import { DebugStopTracker } from "../debug-stop-tracker";
import type { Webview } from "../webview/webview";

function createTracker(request: DebugSession["customRequest"], type = "cppdbg", isActive = () => true)
{
    const session = { id: "test", type, customRequest: request } as DebugSession;
    const sendSnapshot: Webview["sendSnapshot"] = () => assert.fail("An empty or superseded stop reached the webview");
    const view = {
        isActive,
        clearPendingSnapshot: () => {},
        sendSnapshot
    } as Webview;
    return new DebugStopTracker(session, "", view);
}

function stop(tracker: DebugStopTracker, id: number)
{
    const event: DebugProtocol.StoppedEvent = { type: "event", seq: id, event: "stopped",
        body: { reason: "step", threadId: id } };
    tracker.onDidSendMessage(event);
}

suite("Snapshot collection while stepping", () =>
{
    test("Stops processing superseded responses in a burst of steps", async () =>
    {
        const requests: string[] = [];
        const tracker = createTracker(async (command, args) =>
        {
            requests.push(command + ":" + args.threadId);
            return { stackFrames: args.threadId === 12 ? [] : [{ id: 99 }] };
        });
        for (let id = 1; id <= 12; ++id) {
            stop(tracker, id);
            if (id < 12) {
                tracker.onWillReceiveMessage({ seq: id, type: "request", command: "next" });
            }
        }
        await waitForNextTurn();
        assert.deepEqual(requests, Array.from({ length: 12 }, (_, index) => "stackTrace:" + (index + 1)));
    });

    test("Skips a stopped event without a thread ID", async () =>
    {
        const requests: string[] = [];
        const tracker = createTracker(async command =>
        {
            requests.push(command);
            return { threads: [] };
        });
        const event: DebugProtocol.StoppedEvent = { type: "event", seq: 1, event: "stopped",
            body: { reason: "breakpoint" } };

        tracker.onDidSendMessage(event);
        await waitForNextTurn();
        assert.deepEqual(requests, []);
    });

    test("Starts collecting immediately when a stopped event arrives", () =>
    {
        const threads: number[] = [];
        const tracker = createTracker(async (_command, args) =>
        {
            threads.push(args.threadId);
            return { stackFrames: [] };
        });

        stop(tracker, 1);
        assert.deepEqual(threads, [1]);
    });

    test("Skips collection when the debug view is inactive", () =>
    {
        let viewIsActive = false;
        const threads: number[] = [];
        const tracker = createTracker(async (_command, args) =>
        {
            threads.push(args.threadId);
            return { stackFrames: [] };
        }, "cppdbg", () => viewIsActive);

        stop(tracker, 1);
        assert.deepEqual(threads, []);

        viewIsActive = true;
        stop(tracker, 2);
        assert.deepEqual(threads, [2]);

        viewIsActive = false;
        stop(tracker, 3);
        assert.deepEqual(threads, [2]);
    });

    for (const [command, type] of [
        ["next", "cppdbg"], ["continue", "cppdbg"], ["stepIn", "cppdbg"], ["stepOut", "cppdbg"],
        ["restart", "lldb"], ["restart", "lldb-dap"]
    ]) {
        test(`Starts the new stop without waiting for the cancelled response after ${command} (${type})`, async () =>
        {
            let release!: (response: object) => void;
            const delayedResponse = new Promise<object>(resolve => { release = resolve; });
            const requests: string[] = [];
            const tracker = createTracker(async (request, args) =>
            {
                requests.push(request + ":" + args.threadId);
                return args.threadId === 1 ? delayedResponse : { stackFrames: [] };
            }, type);

            stop(tracker, 1);
            tracker.onWillReceiveMessage({ seq: 5, type: "request", command });
            stop(tracker, 2);
            assert.deepEqual(requests, ["stackTrace:1", "stackTrace:2"]);
            tracker.onDidSendMessage({ type: "response", seq: 6, request_seq: 5, command, success: true });

            release({ stackFrames: [{ id: 99 }] });
            await waitForNextTurn();
            assert.deepEqual(requests, ["stackTrace:1", "stackTrace:2"]);
        });
    }

    test("Cancels the previous collection when the next stop follows a console command", async () =>
    {
        let releasePreviousResponse!: (response: object) => void;
        const previousResponse = new Promise<object>(resolve => { releasePreviousResponse = resolve; });
        const requests: string[] = [];
        const tracker = createTracker(async (command, args) =>
        {
            requests.push(command + ":" + args.threadId);
            return command === "stackTrace" && args.threadId === 1 ? previousResponse : { stackFrames: [] };
        });

        stop(tracker, 1);
        tracker.onWillReceiveMessage({ seq: 2, type: "request", command: "evaluate",
            arguments: { context: "repl", expression: "-exec continue" } });
        stop(tracker, 2);
        assert.deepEqual(requests, ["stackTrace:1", "stackTrace:2"]);

        releasePreviousResponse({ stackFrames: [{ id: 99 }] });
        await waitForNextTurn();
        assert.deepEqual(requests, ["stackTrace:1", "stackTrace:2"]);
    });

    test("Waits for a new stop after a rejected step and cancels when debugging ends", async () =>
    {
        const requests: string[] = [];
        const tracker = createTracker(async (command, args) =>
        {
            requests.push(command + ":" + args.threadId);
            return { stackFrames: args.threadId === 4 ? [] : [{ id: 99 }] };
        });

        stop(tracker, 3);
        tracker.onWillReceiveMessage({ seq: 9, type: "request", command: "next" });
        tracker.onDidSendMessage({ type: "response", seq: 10, request_seq: 9, command: "next", success: false });
        await waitForNextTurn();
        assert.deepEqual(requests, ["stackTrace:3"]);

        stop(tracker, 4);
        await waitForNextTurn();
        assert.deepEqual(requests, ["stackTrace:3", "stackTrace:4"]);

        stop(tracker, 5);
        tracker.onWillReceiveMessage({ seq: 11, type: "request", command: "disconnect" });
        await waitForNextTurn();
        assert.deepEqual(requests, ["stackTrace:3", "stackTrace:4", "stackTrace:5"]);
    });
});
