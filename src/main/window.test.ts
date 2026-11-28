import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMainWindow } from './window'

const electron = vi.hoisted(() => {
  const windows: FakeWindow[] = []

  class FakeWindow {
    handlers = new Map<string, () => void>()
    show = vi.fn()
    focus = vi.fn()
    restore = vi.fn()
    loadURL = vi.fn(() => Promise.resolve())
    webContents = {
      session: { webRequest: { onHeadersReceived: vi.fn() } },
      setWindowOpenHandler: vi.fn(),
      on: vi.fn()
    }

    constructor(public options: { show?: boolean; webPreferences?: Record<string, unknown> }) {
      windows.push(this)
    }

    once(event: string, handler: () => void) {
      this.handlers.set(event, handler)
    }
  }

  return { windows, FakeWindow }
})

vi.mock('electron', () => ({
  app: { isPackaged: false },
  BrowserWindow: electron.FakeWindow
}))

function openWindow() {
  createMainWindow()
  const window = electron.windows.at(-1)
  if (!window) throw new Error('no window was created')
  return window
}

describe('createMainWindow', () => {
  beforeEach(() => {
    electron.windows.length = 0
    vi.stubEnv('ELECTRON_RENDERER_URL', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('shows the window once it is ready', () => {
    vi.stubEnv('THEWRITER_HEADLESS', '')
    const window = openWindow()
    expect(window.options.show).toBe(false)
    expect(window.show).not.toHaveBeenCalled()
    window.handlers.get('ready-to-show')?.()
    expect(window.show).toHaveBeenCalledTimes(1)
    expect(window.options.webPreferences).not.toHaveProperty('backgroundThrottling')
  })

  it('never shows or focuses the window when headless', () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    const window = openWindow()
    window.handlers.get('ready-to-show')?.()
    expect(window.options.show).toBe(false)
    expect(window.show).not.toHaveBeenCalled()
    expect(window.focus).not.toHaveBeenCalled()
    expect(window.restore).not.toHaveBeenCalled()
  })

  it('still loads and runs the renderer at full speed when headless', () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    const window = openWindow()
    expect(window.loadURL).toHaveBeenCalledTimes(1)
    expect(window.options.webPreferences).toMatchObject({
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    })
  })
})
