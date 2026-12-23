// The projection is part of the contract. Refuse values JSON would silently drop.
function snapshot(value, seen = new Set()) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (!value || typeof value !== 'object') throw new TypeError('Use finite JSON values')
  if (seen.has(value)) throw new TypeError('Cyclic observation')
  if (Object.getOwnPropertySymbols(value).length) throw new TypeError('Remove symbol keys')
  seen.add(value)
  let copy
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) throw new TypeError('Use dense arrays')
    copy = Array.from(value, (item) => snapshot(item, seen))
  } else {
    const proto = Object.getPrototypeOf(value)
    if (proto !== null && proto !== Object.prototype) throw new TypeError('Use plain JSON objects')
    copy = Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, snapshot(value[k], seen)]),
    )
  }
  seen.delete(value)
  return copy
}

function frame(value) {
  const obj = snapshot(value)
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).length) {
    throw new TypeError('Return a nonempty object keyed by client, e.g. { ana: [] }')
  }
  return obj
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const pointer = (key) => String(key).replaceAll('~', '~0').replaceAll('/', '~1')

// Report the first different value inside one client frame. Missing differs from null.
function locate(a, b, path = '') {
  if (a === undefined) return { kind: 'added', path, actual: b }
  if (b === undefined) return { kind: 'missing', path, expected: a }
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) {
      const x = Object.hasOwn(a, k) ? a[k] : undefined
      const y = Object.hasOwn(b, k) ? b[k] : undefined
      if (!equal(x, y)) return locate(x, y, path + '/' + pointer(k))
    }
  }
  return { kind: 'changed', path, expected: a, actual: b }
}

function differences(before, after, steps) {
  const found = new Map()
  for (let i = 0; i < steps.length; i++) {
    const a = before[i],
      b = after[i]
    for (const client of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = Object.hasOwn(a, client) ? a[client] : undefined
      const y = Object.hasOwn(b, client) ? b[client] : undefined
      if (!found.has(client) && !equal(x, y)) {
        found.set(client, { client, step: i + 1, label: steps[i].label, ...locate(x, y) })
      }
    }
  }
  return [...found.values()]
}

function schedules(n, plans) {
  if (plans === undefined) return Array.from({ length: n - 1 }, (_, i) => [i + 1])
  if (!Array.isArray(plans) || !plans.length)
    throw new TypeError('Specify at least one eviction plan')
  return plans.map((plan) => {
    if (
      !Array.isArray(plan) ||
      !plan.length ||
      plan.some((x, i) => !Number.isInteger(x) || x < 1 || x >= n || (i && x <= plan[i - 1]))
    ) {
      throw new RangeError('Use increasing step numbers from 1 through ' + (n - 1))
    }
    return [...plan]
  })
}

async function play(open, steps, cuts, project) {
  const room = await open()
  try {
    if (typeof room?.evict !== 'function' || typeof room.step !== 'function') {
      throw new TypeError('open() must provide step() and evict()')
    }
    const trace = []
    for (let i = 0; i < steps.length; i++) {
      const result = await room.step(snapshot(steps[i]))
      trace.push(frame(project(result, i + 1)))
      if (cuts.includes(i + 1)) await room.evict()
    }
    return trace
  } finally {
    await room?.close?.()
  }
}

/** A run without eviction must be repeatable before we can attribute a change. */
export async function compareWakes({ open, steps, plans, expected, project = (x) => x }) {
  if (typeof open !== 'function' || typeof project !== 'function')
    throw new TypeError('Provide open() and a valid projection')
  const actions = snapshot(steps)
  if (
    !Array.isArray(actions) ||
    actions.length < 2 ||
    actions.some((s) => typeof s?.label !== 'string' || !s.label.trim())
  ) {
    throw new TypeError('Provide at least two steps with a label')
  }
  const schedule = schedules(actions.length, plans)
  if (expected !== undefined && (!Array.isArray(expected) || expected.length !== actions.length)) {
    throw new TypeError('expected needs one client frame per step')
  }
  const target = expected && Array.from(expected, frame)
  let runs = 0
  async function pair(cuts) {
    try {
      runs++
      const a = await play(open, actions, cuts, project)
      runs++
      const b = await play(open, actions, cuts, project)
      const changes = differences(a, b, actions)
      if (changes.length) return { reason: 'Repeated runs differ', changes }
      return { trace: a }
    } catch (error) {
      return {
        reason:
          error instanceof Error ? error.message || error.name : String(error) || 'Run failed',
        changes: [],
      }
    }
  }
  const control = await pair([])
  const cases = []
  if (control.reason || (target && !equal(target, control.trace))) {
    return {
      status: 'inconclusive',
      runs,
      cases,
      reason: control.reason ?? 'Control differs from expected',
      changes: control.changes ?? differences(target, control.trace, actions),
    }
  }
  for (const after of schedule) {
    const attempt = await pair(after)
    if (attempt.reason) {
      cases.push({
        after,
        status: 'inconclusive',
        reason: attempt.reason,
        changes: attempt.changes,
      })
      continue
    }
    const changes = differences(control.trace, attempt.trace, actions)
    if (changes.length && changes[0].step <= after[0]) {
      cases.push({ after, status: 'inconclusive', reason: 'Change before first eviction', changes })
    } else cases.push({ after, status: changes.length ? 'diverged' : 'pass', changes })
  }
  const status = cases.some((c) => c.status === 'inconclusive')
    ? 'inconclusive'
    : cases.some((c) => c.status === 'diverged')
      ? 'diverged'
      : 'pass'
  return { status, runs, cases }
}

export function formatReport(report) {
  const lines = [report.status + ' (' + report.runs + ' runs)']
  const print = (c) => {
    if (c.reason) lines.push('  ' + c.reason)
    for (const d of c.changes ?? []) {
      const show = (x) => (x === undefined ? '<absent>' : JSON.stringify(x))
      lines.push(
        '  step ' +
          d.step +
          ' (' +
          d.label +
          '), ' +
          d.client +
          d.path +
          '  ' +
          show(d.expected) +
          ' -> ' +
          show(d.actual),
      )
    }
  }
  print(report)
  for (const c of report.cases) {
    lines.push('evict after ' + c.after.join(', ') + '  ' + c.status)
    print(c)
  }
  return lines.join('\n')
}
