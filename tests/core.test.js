import test from 'node:test'
import assert from 'node:assert/strict'
import { compareWakes, formatReport } from '../src/index.js'

const steps = [{ label: 'open' }, { label: 'write' }, { label: 'read' }]
function session(expected = { a: [1] }, actual = expected) {
  return () => {
    let cold = false
    return {
      step: () => (cold ? actual : expected),
      evict() {
        cold = true
      },
    }
  }
}
test('a fresh instance for every repeat, in order', async () => {
  let created = 0,
    cleaned = 0,
    evicted = 0
  const report = await compareWakes({
    steps,
    open() {
      created++
      return {
        step: () => ({ a: [] }),
        evict: () => {
          evicted++
        },
        close: () => {
          cleaned++
        },
      }
    },
  })
  assert.equal(report.status, 'pass')
  assert.deepEqual([created, cleaned, evicted, report.runs], [6, 6, 4, 6])
  assert.deepEqual(
    report.cases.map((c) => c.after),
    [[1], [2]],
  )
})
test('reports the first change per client, including loss, additions and null', async () => {
  const open = session(
    { a: [0, null], b: { 'x/y~': false }, c: null },
    { a: [0], b: { 'x/y~': 0 }, d: null },
  )
  const report = await compareWakes({ steps, open })
  assert.equal(report.status, 'diverged')
  assert.deepEqual(
    report.cases[0].changes.map((d) => [d.client, d.kind, d.path]),
    [
      ['a', 'missing', '/1'],
      ['b', 'changed', '/x~1y~0'],
      ['c', 'missing', ''],
      ['d', 'added', ''],
    ],
  )
  assert.equal(report.cases[1].changes[0].step, 3)
  assert.match(formatReport(report), /null -> <absent>/)
})
test('keeps array order and ignores object key insertion order', async () => {
  const open = session({ a: { x: 1, z: 2 } }, { a: { z: 2, x: 1 } })
  assert.equal((await compareWakes({ steps, open })).status, 'pass')
  assert.equal(
    (await compareWakes({ steps, open: session({ a: [1, 2] }, { a: [2, 1] }) })).status,
    'diverged',
  )
})
test('two independent controls catch nondeterminism', async () => {
  let id = 0
  const open = () => session({ a: ++id })()
  const r = await compareWakes({ steps, open })
  assert.equal(r.status, 'inconclusive')
  assert.equal(r.runs, 2)
  const stable = await compareWakes({ steps, open, project: (f) => ({ a: typeof f.a }) })
  assert.equal(stable.status, 'pass')
})
test('a broken control cannot pass by matching its own output', async () => {
  const r = await compareWakes({ steps, open: session(), expected: steps.map(() => ({ a: [9] })) })
  assert.equal(r.status, 'inconclusive')
  assert.equal(r.changes[0].step, 1)
})
test('cleanup runs even if an eviction fails', async () => {
  let closed = 0
  const r = await compareWakes({
    steps,
    open: () => ({
      step: () => ({ a: 1 }),
      evict() {
        throw Error('closed')
      },
      close() {
        closed++
      },
    }),
  })
  assert.equal(r.status, 'inconclusive')
  assert.equal(closed, 4)
  assert.equal(r.cases[0].reason, 'closed')
})
test('an unstable cold run is inconclusive', async () => {
  let id = 0
  const r = await compareWakes({ steps, open: () => session({ a: 1 }, { a: ++id })() })
  assert.equal(r.status, 'inconclusive')
  assert.equal(r.cases[0].reason, 'Repeated runs differ')
})
test('a change before the cut cannot be attributed to it', async () => {
  let id = 0
  const r = await compareWakes({ steps, open: () => session({ a: ++id > 2 })() })
  assert.equal(r.cases[0].reason, 'Change before first eviction')
})
test('supports a fault that needs more than one restart', async () => {
  function open() {
    let n = 0
    return {
      evict() {
        n++
      },
      step: () => ({ alice: n < 2 }),
    }
  }
  const r = await compareWakes({ steps, open, plans: [[1], [2], [1, 2]] })
  assert.deepEqual(
    r.cases.map((c) => c.status),
    ['pass', 'pass', 'diverged'],
  )
})
test('rejects invalid plans before starting the experiment', async () => {
  for (const plans of [[], [[0]], [[3]], [[1, 1]], [[2, 1]], [[0.1]], [[]]]) {
    await assert.rejects(compareWakes({ steps, plans, open: session() }))
  }
})
test('rejects unsupported values instead of hiding them', async () => {
  const circular = {}
  circular.a = circular
  for (const value of [
    null,
    {},
    [],
    { a: undefined },
    { a: NaN },
    { a: 2n },
    { a: new Date() },
    circular,
  ]) {
    const r = await compareWakes({ steps, open: session(value) })
    assert.equal(r.status, 'inconclusive')
  }
})
test('takes independent snapshots when an adapter reuses its output', async () => {
  const r = await compareWakes({
    steps,
    open() {
      const state = { a: [] }
      return {
        step: () => state,
        evict() {
          state.a.push('changed')
        },
      }
    },
  })
  assert.equal(r.cases[0].changes[0].step, 2)
})
