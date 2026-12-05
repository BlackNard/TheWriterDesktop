import { afterEach, describe, expect, it, vi } from 'vitest'
import { setApi } from '../api'
import { flushPendingEdits, listenForFlush, registerFlush, trackSave } from './flush'
import { useProjectsStore } from './projectsStore'
import { useSettingsStore } from './settingsStore'
import { useWorkspaceStore } from './workspaceStore'
import type { WriterApi } from '@shared/ipc'
import type { WorkspaceLayout } from '@shared/types'

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function watch(promise: Promise<void>) {
  const state = { done: false, failed: false }
  promise.then(
    () => (state.done = true),
    () => (state.failed = true)
  )
  await new Promise((done) => setTimeout(done, 0))
  return state
}

const layout: WorkspaceLayout = {
  version: 1,
  groups: [],
  modules: [{ moduleId: 'ideas', groupId: null, hidden: false, label: null }]
}

describe('flushPendingEdits', () => {
  afterEach(() => {
    useWorkspaceStore.getState().reset()
    document.body.replaceChildren()
  })

  it('commits the focused field by blurring it', async () => {
    const input = document.createElement('input')
    const blurred = vi.fn()
    input.addEventListener('blur', blurred)
    document.body.append(input)
    input.focus()
    await flushPendingEdits()
    expect(blurred).toHaveBeenCalledTimes(1)
  })

  it('runs registered tasks until they are unregistered', async () => {
    const task = vi.fn(async () => {})
    const unregister = registerFlush(task)
    await flushPendingEdits()
    unregister()
    await flushPendingEdits()
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('fails when a registered task fails', async () => {
    const unregister = registerFlush(async () => {
      throw new Error('autosave')
    })
    await expect(flushPendingEdits()).rejects.toThrow('autosave')
    unregister()
  })

  it('waits for saves in flight, including ones started while waiting', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    void trackSave(first.promise)
    const flushing = flushPendingEdits()
    void trackSave(second.promise)
    first.resolve()
    expect((await watch(flushing)).done).toBe(false)
    second.resolve()
    await expect(flushing).resolves.toBeUndefined()
  })

  it('fails when a save in flight fails', async () => {
    const save = deferred<void>()
    trackSave(save.promise).catch(() => undefined)
    const flushing = flushPendingEdits()
    save.reject(new Error('disk'))
    await expect(flushing).rejects.toThrow('disk')
  })

  it('finishes every save before reporting that one failed', async () => {
    const failing = deferred<void>()
    const slow = deferred<void>()
    const unregister = registerFlush(async () => {
      throw new Error('task')
    })
    trackSave(failing.promise).catch(() => undefined)
    void trackSave(slow.promise)
    const flushing = flushPendingEdits()
    failing.reject(new Error('disk'))
    const state = await watch(flushing)
    expect(state.failed).toBe(false)
    slow.resolve()
    await expect(flushing).rejects.toThrow()
    unregister()
  })

  it('does not wait for a workspace load', async () => {
    setApi({ workspace: { get: () => new Promise(() => {}) } } as unknown as WriterApi)
    void useWorkspaceStore.getState().load('p1')
    await expect(flushPendingEdits()).resolves.toBeUndefined()
  })

  it('does not fail again for a save that already failed', async () => {
    await trackSave(Promise.reject(new Error('old'))).catch(() => undefined)
    await expect(flushPendingEdits()).resolves.toBeUndefined()
  })

  it('waits for a queued workspace change', async () => {
    const saved = deferred<WorkspaceLayout>()
    setApi({
      workspace: { get: async () => layout, save: () => saved.promise }
    } as unknown as WriterApi)
    await useWorkspaceStore.getState().load('p1')
    const applying = useWorkspaceStore.getState().apply((current) => current)
    const flushing = flushPendingEdits()
    expect((await watch(flushing)).done).toBe(false)
    saved.resolve(layout)
    await applying
    await expect(flushing).resolves.toBeUndefined()
  })

  it.each<[string, () => Promise<unknown>]>([
    ['create', () => useProjectsStore.getState().create('A', 'novel')],
    ['rename', () => useProjectsStore.getState().rename('p1', 'B')],
    ['remove', () => useProjectsStore.getState().remove('p1')]
  ])('waits for a project %s', async (_name, change) => {
    const saved = deferred<never>()
    const pending = () => saved.promise
    setApi({
      projects: { create: pending, rename: pending, delete: pending }
    } as unknown as WriterApi)
    change().catch(() => undefined)
    const flushing = flushPendingEdits()
    expect((await watch(flushing)).done).toBe(false)
    saved.reject(new Error('disk'))
    await expect(flushing).rejects.toThrow('disk')
  })

  it('waits for a settings change', async () => {
    const saved = deferred<{ language: 'en'; theme: 'dark' }>()
    setApi({ settings: { set: () => saved.promise } } as unknown as WriterApi)
    const updating = useSettingsStore.getState().update({ theme: 'dark' })
    const flushing = flushPendingEdits()
    expect((await watch(flushing)).done).toBe(false)
    saved.resolve({ language: 'en', theme: 'dark' })
    await updating
    await expect(flushing).resolves.toBeUndefined()
  })
})

describe('listenForFlush', () => {
  function bridge() {
    let request: (id: number) => void = () => {}
    const unsubscribe = vi.fn()
    const lifecycle = {
      onFlushRequest: vi.fn((listener: (id: number) => void) => {
        request = listener
        return unsubscribe
      }),
      reportFlush: vi.fn()
    }
    return { lifecycle, ask: (id: number) => request(id) }
  }

  it.each([
    [true, async () => {}],
    [
      false,
      async () => {
        throw new Error('no')
      }
    ]
  ])('reports saved %s for the request', async (saved, task) => {
    const { lifecycle, ask } = bridge()
    const unregister = registerFlush(task)
    listenForFlush(lifecycle)
    ask(7)
    await vi.waitFor(() => expect(lifecycle.reportFlush).toHaveBeenCalledWith(7, saved))
    unregister()
  })
})
