import { WriterError } from '@shared/ipc'
import { create } from 'zustand'
import { registerFlush, trackSave } from './flush'

export type SaveState = 'saved' | 'pending' | 'saving' | 'failed'

type Save = (value: unknown) => Promise<unknown>

interface Entry {
  value: unknown
  save: Save
  dirty: boolean
  failed: boolean
  retryMs: number
  deadline: number | null
  timer: ReturnType<typeof setTimeout> | undefined
  running: Promise<void> | null
  unregister(): void
}

const PAUSE_MS = 800
const LONGEST_WAIT_MS = 5000
const FIRST_RETRY_MS = 2000
const LONGEST_RETRY_MS = 30_000

const entries = new Map<string, Entry>()

export const useSaveStatus = create<{ states: Record<string, SaveState> }>()(() => ({
  states: {}
}))

function publish(key: string): void {
  const entry = entries.get(key)
  const states = { ...useSaveStatus.getState().states }
  if (!entry) delete states[key]
  else if (entry.failed) states[key] = 'failed'
  else states[key] = entry.running ? 'saving' : 'pending'
  useSaveStatus.setState({ states })
}

function drop(key: string): void {
  const entry = entries.get(key)
  if (!entry) return
  clearTimeout(entry.timer)
  entry.unregister()
  entries.delete(key)
  publish(key)
}

function schedule(key: string, entry: Entry, delayMs: number): void {
  clearTimeout(entry.timer)
  entry.timer = setTimeout(() => void writeOnce(key).catch(() => undefined), delayMs)
}

function scheduleAfterPause(key: string, entry: Entry): void {
  entry.deadline ??= Date.now() + LONGEST_WAIT_MS
  schedule(key, entry, Math.max(0, Math.min(PAUSE_MS, entry.deadline - Date.now())))
}

async function write(key: string, entry: Entry): Promise<void> {
  clearTimeout(entry.timer)
  const value = entry.value
  entry.dirty = false
  entry.deadline = null
  try {
    await trackSave(entry.save(value))
  } catch (error) {
    if (entries.get(key) !== entry) return
    if (error instanceof WriterError && error.code === 'not_found') {
      drop(key)
      return
    }
    entry.dirty = true
    entry.failed = true
    schedule(key, entry, entry.retryMs)
    entry.retryMs = Math.min(entry.retryMs * 2, LONGEST_RETRY_MS)
    throw error
  }
  if (entries.get(key) !== entry) return
  entry.failed = false
  entry.retryMs = FIRST_RETRY_MS
  if (!entry.dirty) drop(key)
}

function writeOnce(key: string): Promise<void> {
  const entry = entries.get(key)
  if (!entry) return Promise.resolve()
  if (entry.running) return entry.running
  if (!entry.dirty) return Promise.resolve()
  const running = write(key, entry).finally(() => {
    entry.running = null
    if (entries.get(key) !== entry) return
    if (entry.dirty && !entry.failed) scheduleAfterPause(key, entry)
    publish(key)
  })
  entry.running = running
  publish(key)
  return running
}

export async function flushSave(key: string): Promise<void> {
  for (;;) {
    const entry = entries.get(key)
    if (!entry) return
    if (entry.running) await entry.running.catch(() => undefined)
    else if (entry.dirty) await writeOnce(key)
    else return
  }
}

export function queueSave<T>(key: string, value: T, save: (value: T) => Promise<unknown>): void {
  let entry = entries.get(key)
  if (!entry) {
    entry = {
      value,
      save: save as Save,
      dirty: true,
      failed: false,
      retryMs: FIRST_RETRY_MS,
      deadline: null,
      timer: undefined,
      running: null,
      unregister: registerFlush(() => flushSave(key))
    }
    entries.set(key, entry)
  }
  entry.value = value
  entry.save = save as Save
  entry.dirty = true
  if (!entry.running && !entry.failed) scheduleAfterPause(key, entry)
  publish(key)
}

export function pendingValue<T>(key: string): T | undefined {
  return entries.get(key)?.value as T | undefined
}

export async function retrySaves(): Promise<boolean> {
  const results = await Promise.allSettled([...entries.keys()].map(flushSave))
  return results.every((result) => result.status === 'fulfilled')
}

export function discardSaves(ids: readonly string[]): void {
  for (const key of [...entries.keys()]) {
    if (key.split(':').some((part) => ids.includes(part))) drop(key)
  }
}

export function resetSaves(): void {
  for (const key of [...entries.keys()]) drop(key)
}
