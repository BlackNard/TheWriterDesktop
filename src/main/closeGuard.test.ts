import { FLUSH_REPLY, FLUSH_REQUEST } from '@shared/ipc'
import type { BrowserWindow, IpcMain } from 'electron'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackupTracker, guardClose, requestFlush, type CloseOptions } from './closeGuard'

const appUrl = 'file:///app/index.html'

function fakeWindow() {
  const emitter = new EventEmitter()
  const webContents = { send: vi.fn(), isCrashed: vi.fn(() => false), isLoading: vi.fn(() => false) }
  const window = {
    webContents,
    on: (name: string, listener: (...args: unknown[]) => void) => emitter.on(name, listener),
    isDestroyed: vi.fn(() => false),
    close: vi.fn(() => attempt())
  }
  function attempt() {
    const event = { preventDefault: vi.fn() }
    emitter.emit('close', event)
    return event
  }
  return { window: window as unknown as BrowserWindow, raw: window, webContents, attempt }
}

async function settle() {
  await vi.advanceTimersByTimeAsync(0)
}

describe('requestFlush', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function setup() {
    const ipc = new EventEmitter()
    const target = fakeWindow()
    const result = requestFlush(ipc as unknown as IpcMain, target.window, appUrl, 5000)
    const id = target.webContents.send.mock.calls[0]?.[1] as number
    const reply = (saved: unknown, from: unknown = target.webContents, url = appUrl, token = id) =>
      ipc.emit(FLUSH_REPLY, { sender: from, senderFrame: { url } }, token, saved)
    return { ipc, target, result, id, reply }
  }

  it('asks the renderer and reports a successful save', async () => {
    const { ipc, target, result, id, reply } = setup()
    expect(target.webContents.send).toHaveBeenCalledWith(FLUSH_REQUEST, id)
    reply(true)
    await expect(result).resolves.toBe('saved')
    expect(ipc.listenerCount(FLUSH_REPLY)).toBe(0)
  })

  it('reports a failed save', async () => {
    const { result, reply } = setup()
    reply(false)
    await expect(result).resolves.toBe('failed')
  })

  it('times out when nothing answers', async () => {
    const { ipc, result } = setup()
    await vi.advanceTimersByTimeAsync(5000)
    await expect(result).resolves.toBe('timeout')
    expect(ipc.listenerCount(FLUSH_REPLY)).toBe(0)
  })

  it('ignores replies from another sender, another page or an older request', async () => {
    const { result, id, reply, target } = setup()
    reply(true, {})
    reply(true, target.webContents, 'https://evil.example/')
    reply(true, target.webContents, appUrl, id - 1)
    await vi.advanceTimersByTimeAsync(5000)
    await expect(result).resolves.toBe('timeout')
  })

  it('ignores a reply whose frame can no longer be read', async () => {
    const { ipc, result, id, target } = setup()
    const event = {
      sender: target.webContents,
      get senderFrame(): never {
        throw new Error('disposed')
      }
    }
    expect(() => ipc.emit(FLUSH_REPLY, event, id, true)).not.toThrow()
    await vi.advanceTimersByTimeAsync(5000)
    await expect(result).resolves.toBe('timeout')
  })

  it('fails at once for a crashed renderer and passes a page still loading', async () => {
    const ipc = new EventEmitter() as unknown as IpcMain
    const crashed = fakeWindow()
    crashed.webContents.isCrashed.mockReturnValue(true)
    await expect(requestFlush(ipc, crashed.window, appUrl, 5000)).resolves.toBe('failed')
    const loading = fakeWindow()
    loading.webContents.isLoading.mockReturnValue(true)
    await expect(requestFlush(ipc, loading.window, appUrl, 5000)).resolves.toBe('saved')
  })
})

describe('guardClose', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function guard(overrides: Partial<CloseOptions> = {}) {
    const target = fakeWindow()
    const options: CloseOptions = {
      flush: vi.fn(async () => 'saved' as const),
      backupsBusy: () => false,
      backupsIdle: vi.fn(async () => {}),
      backupTimeoutMs: 15000,
      confirmClose: vi.fn(async () => false),
      ...overrides
    }
    const control = guardClose(target.window, options)
    return { target, options, control }
  }

  it('lets the window close at once when told to, and guards again when told that', async () => {
    const { target, options, control } = guard()
    const held = () => target.attempt().preventDefault.mock.calls.length > 0
    control.allow()
    expect(held()).toBe(false)
    expect(options.flush).not.toHaveBeenCalled()
    control.rearm()
    expect(held()).toBe(true)
  })

  it('holds the close until the flush succeeds, then closes', async () => {
    let finish: (value: 'saved') => void = () => {}
    const { target, options } = guard({
      flush: () => new Promise((done) => (finish = done))
    })
    const event = target.attempt()
    expect(event.preventDefault).toHaveBeenCalled()
    await settle()
    expect(target.raw.close).not.toHaveBeenCalled()
    finish('saved')
    await settle()
    expect(target.raw.close).toHaveBeenCalledTimes(1)
    expect(target.raw.close.mock.results[0].value.preventDefault).not.toHaveBeenCalled()
    expect(options.confirmClose).not.toHaveBeenCalled()
  })

  it('starts one flush for repeated close attempts', async () => {
    const flush = vi.fn(() => new Promise<'saved'>(() => {}))
    const { target } = guard({ flush })
    target.attempt()
    expect(target.attempt().preventDefault).toHaveBeenCalled()
    expect(flush).toHaveBeenCalledTimes(1)
  })

  it.each(['failed', 'timeout'] as const)(
    'stays open after a %s flush when the user keeps it, and can try again',
    async (outcome) => {
      const { target, options } = guard({ flush: vi.fn(async () => outcome) })
      target.attempt()
      await settle()
      expect(options.confirmClose).toHaveBeenCalledWith('save')
      expect(target.raw.close).not.toHaveBeenCalled()
      target.attempt()
      await settle()
      expect(options.flush).toHaveBeenCalledTimes(2)
    }
  )

  it('closes after a failed flush when the user chooses to', async () => {
    const { target } = guard({
      flush: async () => 'failed',
      confirmClose: async () => true
    })
    target.attempt()
    await settle()
    expect(target.raw.close).toHaveBeenCalledTimes(1)
  })

  it('treats a flush that throws as failed', async () => {
    const { target, options } = guard({
      flush: async () => {
        throw new Error('boom')
      }
    })
    target.attempt()
    await settle()
    expect(options.confirmClose).toHaveBeenCalledWith('save')
  })

  it('never traps the user when the question itself fails', async () => {
    const { target } = guard({
      flush: async () => 'failed',
      confirmClose: async () => {
        throw new Error('no dialog')
      }
    })
    target.attempt()
    await settle()
    expect(target.raw.close).toHaveBeenCalledTimes(1)
  })

  it('waits for a running backup', async () => {
    let finish: () => void = () => {}
    let busy = true
    const { target, options } = guard({
      backupsBusy: () => busy,
      backupsIdle: () =>
        new Promise<void>((done) => {
          finish = () => {
            busy = false
            done()
          }
        })
    })
    target.attempt()
    await vi.advanceTimersByTimeAsync(14000)
    expect(target.raw.close).not.toHaveBeenCalled()
    finish()
    await settle()
    expect(target.raw.close).toHaveBeenCalledTimes(1)
    expect(options.confirmClose).not.toHaveBeenCalled()
  })

  it.each([
    [true, 1],
    [false, 0]
  ])('asks about a backup that hangs (close anyway: %s)', async (answer, closes) => {
    const { target, options } = guard({
      backupsBusy: () => true,
      backupsIdle: () => new Promise<void>(() => {}),
      confirmClose: vi.fn(async () => answer)
    })
    target.attempt()
    await vi.advanceTimersByTimeAsync(15000)
    expect(options.confirmClose).toHaveBeenCalledWith('backup')
    expect(target.raw.close).toHaveBeenCalledTimes(closes)
  })
})

describe('guardClose ordering', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function run(startBackupDuringFirstFlush: boolean) {
    const order: string[] = []
    let busy = true
    const target = fakeWindow()
    guardClose(target.window, {
      backupsBusy: () => busy,
      backupsIdle: async () => {
        order.push('backup')
        busy = false
      },
      backupTimeoutMs: 15000,
      flush: async () => {
        order.push('flush')
        if (startBackupDuringFirstFlush && order.filter((step) => step === 'flush').length === 1) {
          busy = true
        }
        return 'saved'
      },
      confirmClose: async () => false
    })
    target.attempt()
    return { order, target }
  }

  it('flushes after the backup so edits made while waiting are saved', async () => {
    const { order, target } = run(false)
    await settle()
    expect(order).toEqual(['backup', 'flush'])
    expect(target.raw.close).toHaveBeenCalledTimes(1)
  })

  it('waits and flushes again when a backup starts during the flush', async () => {
    const { order, target } = run(true)
    await settle()
    expect(order).toEqual(['backup', 'flush', 'backup', 'flush'])
    expect(target.raw.close).toHaveBeenCalledTimes(1)
  })
})

describe('createBackupTracker', () => {
  it('is idle only after every tracked backup settles, even a failed one', async () => {
    const tracker = createBackupTracker()
    let reject: (error: Error) => void = () => {}
    expect(tracker.busy()).toBe(false)
    const failing = tracker.track(new Promise((_, fail) => (reject = fail)))
    expect(tracker.busy()).toBe(true)
    let idle = false
    const waiting = tracker.idle().then(() => (idle = true))
    await Promise.resolve()
    expect(idle).toBe(false)
    reject(new Error('disk'))
    await expect(failing).rejects.toThrow('disk')
    await waiting
    expect(idle).toBe(true)
  })
})
