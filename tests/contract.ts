import { compareWakes, formatReport } from '../src/index.js'
import { durableSession } from '../src/cloudflare.js'
declare const client: DurableObjectNamespace
const open = durableSession(client, (stub) => ({
  async step(action) {
    return { ana: await (await stub.fetch('https://sheet.test/' + action.label)).text() }
  },
}))
formatReport(await compareWakes({ open, steps: [{ label: 'write' }, { label: 'read' }] }))
