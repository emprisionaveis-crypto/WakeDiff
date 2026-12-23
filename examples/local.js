import { compareWakes, formatReport } from '../src/index.js'

const steps = [{ label: 'Subscribe to B2' }, { label: 'Write 15' }, { label: 'Read B2' }]
for (const persist of [false, true]) {
  const report = await compareWakes({
    steps,
    open() {
      let watching = false,
        stored = 10
      return {
        step({ label }) {
          if (label === 'Subscribe to B2') {
            watching = true
            return { ana: ['subscribed'], bia: [] }
          }
          if (label === 'Write 15') {
            stored = 15
            return { ana: watching ? [{ B2: stored }] : [], bia: ['saved'] }
          }
          return { ana: [stored], bia: [] }
        },
        evict() {
          if (!persist) watching = false
        },
      }
    },
  })
  console.log(persist ? '\nRestored subscription' : 'Memory only')
  console.log(formatReport(report))
  if (report.status !== (persist ? 'pass' : 'diverged')) process.exitCode = 1
}
