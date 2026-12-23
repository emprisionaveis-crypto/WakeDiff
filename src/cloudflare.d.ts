import type { Step, Frame, Session } from './index.js'
type Maybe<T> = T | Promise<T>
export function durableSession<Id, Stub, S extends Step = Step, R = Frame>(
  namespace: { newUniqueId(): Id; get(id: Id): Stub },
  connect: (stub: Stub) => Maybe<Omit<Session<S, R>, 'evict'>>,
): () => Promise<Session<S, R>>
