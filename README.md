# WakeDiff

[Guia em português](docs/pt-BR.md)

Ana watches cell B2. Bia writes 15 and gets a receipt. Ana's socket stays open, but the update never arrives.

WakeDiff replays a session with and without Durable Object eviction. It shows the first message that changed for each client and the step after which the object left memory.

## See the missing message

Use Node.js 22.19+ on the 22.x line or Node.js 24+. Install the test dependencies in this directory.

```sh
npm ci
npm run test:workers -- --reporter=verbose
```

The integration suite uses a local Worker and two WebSockets. It needs no Cloudflare account. One test deliberately loses a subscription and checks that WakeDiff locates the missing update.

```text
Memory only
diverged (8 runs)
evict after 1  diverged
  step 2 (Write 15 to B2), ana/0  {"B2":15} -> <absent>
evict after 2  pass
evict after 1, 2  diverged
  step 2 (Write 15 to B2), ana/0  {"B2":15} -> <absent>
```

The first eviction matters because Ana subscribed in step 1. Evicting after step 2 is too late to lose that update. The last read still returns 15 in both versions.

The [example Worker](examples/worker/sheet.js) stores the subscription with `serializeAttachment`. Its constructor reads the attachment when the object wakes. With that line enabled, all three schedules pass.

For a short demonstration without installing the Worker dependencies, run `node examples/local.js`. That script uses an in-memory model. The WebSocket checks live in [sheet.spec.js](examples/worker/sheet.spec.js).

## Add a scenario

In a Workers Vitest file, pass a factory that creates a fresh session. Have each step return a JSON object keyed by client. The example waits for an end marker on each socket, so an empty list means the client received no updates during that step.

```js
import { env } from 'cloudflare:workers'
import { expect, it } from 'vitest'
import { compareWakes, formatReport } from '../../src/index.js'
import { durableSession } from '../../src/cloudflare.js'
import { connect, steps } from './client.js'

it('keeps Ana subscribed', async () => {
  const report = await compareWakes({
    open: durableSession(env.SHEETS, stub => connect(stub, true)),
    steps,
    plans: [[1], [2], [1, 2]],
  })
  expect(report.status, formatReport(report)).toBe('pass')
})
```

The paths above assume a file next to `examples/worker/client.js`. When consuming an installed copy, import `wakediff` and `wakediff/cloudflare` in place of the two source paths. Keep the Cloudflare entry point in test files.

## When to trust a result

WakeDiff repeats the control and every eviction plan. If the controls disagree, it stops. If a repeated plan produces different results, the report marks that plan inconclusive. Add `expected` to catch a broken baseline. Two equally empty traces can agree even when your service failed.

Forced eviction tests recovery. Natural hibernation, timing, billing and network reliability need separate checks.

[Adapter contract](docs/adapters.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
