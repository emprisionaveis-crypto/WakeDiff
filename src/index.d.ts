export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type Frame = Record<string, Json>
export type Step = { label: string; [key: string]: Json }
type Awaitable<T> = T | Promise<T>
export interface Session<S, R> {
  step(action: S): Awaitable<R>
  evict(): Awaitable<void>
  close?(): Awaitable<void>
}
export interface Change {
  client: string
  step: number
  label: string
  kind: 'missing' | 'added' | 'changed'
  path: string
  expected?: Json
  actual?: Json
}
export type Status = 'pass' | 'diverged' | 'inconclusive'
export interface WakeReport {
  status: Status
  runs: number
  reason?: string
  changes?: Change[]
  cases: { after: number[]; status: Status; changes: Change[]; reason?: string }[]
}
export function compareWakes<S extends Step, R = Frame>(options: {
  open: () => Awaitable<Session<S, R>>
  steps: S[]
  plans?: number[][]
  expected?: Frame[]
  project?: (data: R, step: number) => Frame
}): Promise<WakeReport>
export function formatReport(report: WakeReport): string
