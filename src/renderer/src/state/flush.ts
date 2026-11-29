import type { LifecycleBridge } from '@shared/ipc'

type FlushTask = () => Promise<void>

const tasks = new Set<FlushTask>()
const saves = new Set<Promise<unknown>>()

export function registerFlush(task: FlushTask): () => void {
  tasks.add(task)
  return () => {
    tasks.delete(task)
  }
}

export function trackSave<T>(save: Promise<T>): Promise<T> {
  saves.add(save)
  const forget = () => saves.delete(save)
  save.then(forget, forget)
  return save
}

export async function flushPendingEdits(): Promise<void> {
  const focused = document.activeElement
  if (focused instanceof HTMLElement) focused.blur()
  const results: PromiseSettledResult<unknown>[] = await Promise.allSettled(
    [...tasks].map(async (task) => task())
  )
  while (saves.size > 0) results.push(...(await Promise.allSettled(saves)))
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) throw failure.reason
}

export function listenForFlush(lifecycle: LifecycleBridge): () => void {
  return lifecycle.onFlushRequest((id) => {
    flushPendingEdits().then(
      () => lifecycle.reportFlush(id, true),
      () => lifecycle.reportFlush(id, false)
    )
  })
}
