# Test a subscription in your Worker

Start with one subscriber, one writer and one value. Keep all state local to the test. An adapter can call your own code, so use test bindings and fake any outbound effects before replaying a scenario.

## Session boundary

`compareWakes({ open, steps, plans, expected, project })` returns a promise for a report.

- `open()` creates a new session. It must return `step(action)` and `evict()`. Supply `close()` to release resources after a run. All three methods may be asynchronous. Clean up partial connections in `open` if it throws.
- `steps` contains at least two JSON objects with a nonempty `label`. The adapter gets a copy on every call. Establish a session in `open` and do the first observable action in step 1.
- `plans` is optional. Each inner list gives increasing, one-based steps after which to evict. For three actions the default is `[[1],[2]]`. Add `[1,2]` as a third plan to test two evictions in one session.
- `expected` is an optional array of client frames, one per step. Provide it when a missing subscription might already affect the control.
- `project(raw, stepNumber)` is an optional synchronous transformation. Remove a request ID here if the test only cares about the payload. Keep the client identity, event order and duplicate messages. Expected frames use the projected shape.

A frame is a nonempty object such as `{ "ana": [], "bia": [{"saved":15}] }`. Use plain JSON values. The comparison ignores object key order, preserves array order and distinguishes null from a missing entry. A client with no events should still have a key.

## When to stop collecting events

In [client.js](../examples/worker/client.js), each client registers listeners before the actor sends a command. The server sends a step marker to every socket after its updates. The test waits for both markers. A timer limits the wait. If a marker is missing, the run is inconclusive. The timer cannot turn an unobserved response into evidence of lost data.

For a different protocol, use a server acknowledgment or a test-only barrier that covers each client. Set a deadline on your own adapter methods. The comparison engine waits for their promises.

## How to read a failure

Look at `report.cases`. Each result contains the steps in `after`, a status and the first difference per affected client. The `path` is a JSON Pointer relative to that client. An empty path refers to the entire client's entry. For `missing`, read `expected`. For `added`, read `actual`. A changed value includes both. Reports can contain payloads and adapter errors. Use synthetic data.

| Status | Meaning |
| --- | --- |
| pass | The control and all completed plans matched in both repetitions. |
| diverged | A repeatable difference appeared after eviction. |
| inconclusive | Controls disagreed, an expectation failed, a run threw, or a difference appeared before an eviction or varied on repetition. |

An inconclusive plan takes precedence in the overall status. Check individual cases for other reproducible differences. An invalid plan rejects the promise before opening a session. For N steps, the default schedule creates 2N sessions when all runs complete. Each session executes N steps. Use selected plans for a long trace.

## Cloudflare integration

`durableSession(namespace, connect)` supplies a fresh object ID and calls `connect(stub)` for each repetition. Return a client with `step` and optional `close`. The adapter uses [evictDurableObject](https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/) with WebSockets set to hibernate. Target a running Durable Object in the main Worker of the [Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/write-your-first-test/).

The [hibernation example](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/) shows how to restore socket attachments. The [lifecycle guide](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) explains when the platform can hibernate an object. The [original test helper request](https://github.com/cloudflare/workers-sdk/issues/5423) describes why a direct eviction hook is useful.
