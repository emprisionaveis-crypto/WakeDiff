import { evictDurableObject } from 'cloudflare:test'

// Use only from the Workers test runtime. Keep this import out of production workers.
export function durableSession(namespace, connect) {
  return async () => {
    const stub = namespace.get(namespace.newUniqueId())
    const client = await connect(stub)
    return {
      step: (action) => client.step(action),
      close: () => client.close?.(),
      evict: () => evictDurableObject(stub, { webSockets: 'hibernate' }),
    }
  }
}
