function listen(socket, seq, signal) {
  return new Promise((resolve, reject) => {
    const events = []
    function fail() {
      reject(new Error('WebSocket closed before the end of the step'))
    }
    socket.addEventListener('error', fail, { signal })
    socket.addEventListener('close', fail, { signal })
    socket.addEventListener(
      'message',
      ({ data }) => {
        try {
          const event = JSON.parse(data)
          if (event.done === seq) resolve(events)
          else if ('done' in event) reject(new Error('Unexpected step marker'))
          else events.push(event)
        } catch (error) {
          reject(error)
        }
      },
      { signal },
    )
  })
}

export async function connect(stub, persist) {
  const sockets = new Map()
  let seq = 0
  function close() {
    for (const socket of sockets.values()) socket.close(1000, 'Finished')
  }
  try {
    for (const name of ['ana', 'bia']) {
      const res = await stub.fetch('https://sheet.test/', { headers: { Upgrade: 'websocket' } })
      if (res.status !== 101 || !res.webSocket) throw new Error('Expected a WebSocket upgrade')
      res.webSocket.accept()
      sockets.set(name, res.webSocket)
    }
  } catch (error) {
    close()
    throw error
  }

  return {
    close,
    async step({ actor, op, value }) {
      const controller = new AbortController()
      const current = ++seq
      let timer
      try {
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Missing end marker')), 3000)
        })
        const frames = [...sockets].map(async ([name, socket]) => [
          name,
          await listen(socket, current, controller.signal),
        ])
        const received = Promise.race([Promise.all(frames), deadline])
        try {
          sockets.get(actor).send(JSON.stringify({ op, value, seq: current, persist }))
        } catch (error) {
          received.catch(() => {})
          throw error
        }
        return Object.fromEntries(await received)
      } finally {
        clearTimeout(timer)
        controller.abort()
      }
    },
  }
}
export const steps = [
  { label: 'Subscribe to B2', actor: 'ana', op: 'watch' },
  { label: 'Write 15 to B2', actor: 'bia', op: 'edit', value: 15 },
  { label: 'Read B2', actor: 'ana', op: 'read' },
]
