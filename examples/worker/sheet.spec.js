import { env } from 'cloudflare:workers'
import { evictDurableObject } from 'cloudflare:test'
import { it, expect } from 'vitest'
import { connect, steps } from './client.js'
import { durableSession } from '../../src/cloudflare.js'
import { compareWakes, formatReport } from '../../src/index.js'

it('resumes both sockets and recovers the subscription', async () => {
  const stub = env.SHEETS.get(env.SHEETS.newUniqueId())
  const room = await connect(stub, true)
  try {
    expect((await room.step(steps[0])).ana).toEqual([{ watching: 'B2' }])
    await evictDurableObject(stub, { webSockets: 'hibernate' })
    expect(await room.step(steps[1])).toEqual({ ana: [{ B2: 15 }], bia: [{ saved: 15 }] })
  } finally {
    room.close()
  }
})

const expected = [
  { ana: [{ watching: 'B2' }], bia: [] },
  { ana: [{ B2: 15 }], bia: [{ saved: 15 }] },
  { ana: [{ current: 15 }], bia: [] },
]

function check(persist) {
  return compareWakes({
    open: durableSession(env.SHEETS, (stub) => connect(stub, persist)),
    steps,
    expected,
    plans: [[1], [2], [1, 2]],
  })
}

it('pinpoints the update Ana missed while Bia received confirmation', async () => {
  const report = await check(false)
  console.info('Memory only\n' + formatReport(report))
  expect(report.status, formatReport(report)).toBe('diverged')
  expect(report.runs).toBe(8)
  expect(report.cases.map((c) => c.status)).toEqual(['diverged', 'pass', 'diverged'])
  expect(report.cases[0].changes).toEqual([
    {
      step: 2,
      label: 'Write 15 to B2',
      client: 'ana',
      kind: 'missing',
      path: '/0',
      expected: { B2: 15 },
    },
  ])
})

it('restores the watch from an attachment after either or both steps', async () => {
  const report = await check(true)
  console.info('Restored subscription\n' + formatReport(report))
  expect(report.status, formatReport(report)).toBe('pass')
  expect(report.runs).toBe(8)
})
