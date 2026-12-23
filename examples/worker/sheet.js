import { DurableObject } from 'cloudflare:workers'

// One sheet per run. A client subscribes to B2, then a different client edits it.
export class Sheet extends DurableObject {
  watchers = new Set()

  constructor(ctx, env) {
    super(ctx, env)
    for (const ws of ctx.getWebSockets()) {
      if (ws.deserializeAttachment()?.watching) this.watchers.add(ws)
    }
  }

  fetch(request) {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws, data) {
    const { op, persist, value, seq } = JSON.parse(data)
    if (op === 'watch') {
      this.watchers.add(ws)
      // Remove the line below to reproduce a lost subscription after eviction.
      if (persist) ws.serializeAttachment({ watching: true })
      ws.send(JSON.stringify({ watching: 'B2' }))
    } else if (op === 'edit') {
      await this.ctx.storage.put('B2', value)
      ws.send(JSON.stringify({ saved: value }))
      for (const watcher of this.watchers) watcher.send(JSON.stringify({ B2: value }))
    } else if (op === 'read') {
      ws.send(JSON.stringify({ current: (await this.ctx.storage.get('B2')) ?? 10 }))
    }
    // A separate end marker on each socket preserves the order seen by that client.
    for (const socket of this.ctx.getWebSockets()) socket.send(JSON.stringify({ done: seq }))
  }

  webSocketClose(ws) {
    this.watchers.delete(ws)
  }
}
export default { fetch: () => new Response('Use the local Vitest example.', { status: 404 }) }
