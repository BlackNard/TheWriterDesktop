import { CHANNELS } from '@shared/ipc'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn(),
  invoke: vi.fn()
}))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: mocks.exposeInMainWorld },
  ipcRenderer: { invoke: mocks.invoke }
}))

type Exposed = Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>

async function loadBridge(): Promise<Exposed> {
  await import('./index')
  return mocks.exposeInMainWorld.mock.calls[0][1] as Exposed
}

describe('preload', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('exposes only the writer bridge', async () => {
    await loadBridge()
    expect(mocks.exposeInMainWorld.mock.calls).toEqual([['writer', expect.any(Object)]])
  })

  it('offers exactly one method per channel', async () => {
    const bridge = await loadBridge()
    const names = Object.entries(bridge).flatMap(([group, methods]) =>
      Object.keys(methods).map((method) => `${group}:${method}`)
    )
    expect(names.sort()).toEqual(Object.values(CHANNELS).sort())
  })

  it.each(Object.values(CHANNELS))(
    'invokes %s with the arguments in order and returns the raw result',
    async (channel) => {
      const failure = { ok: false, error: { code: 'validation', message: 'Nope' } }
      mocks.invoke.mockResolvedValueOnce(failure)
      const [group, method] = channel.split(':')
      const bridge = await loadBridge()
      await expect(bridge[group][method]('first', { second: 2 })).resolves.toBe(failure)
      expect(mocks.invoke.mock.calls).toEqual([[channel, 'first', { second: 2 }]])
    }
  )
})
