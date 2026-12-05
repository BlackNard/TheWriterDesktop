import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCsp, SECURE_WEB_PREFERENCES } from './security'
import { createMainWindow, getAppUrl } from './window'

type NavigationHandler = (event: { url: string; preventDefault: () => void }) => void

type HeadersListener = (
  details: { responseHeaders?: Record<string, string[]> },
  callback: (response: { responseHeaders?: Record<string, string[]> }) => void
) => void

const electron = vi.hoisted(() => {
  const windows: FakeWindow[] = []
  const app = { isPackaged: false }

  class FakeWindow {
    handlers = new Map<string, () => void>()
    show = vi.fn()
    maximize = vi.fn()
    focus = vi.fn()
    restore = vi.fn()
    loadURL = vi.fn((_url: string) => Promise.resolve())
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

  return { app, windows, FakeWindow }
})

vi.mock('electron', () => ({
  app: electron.app,
  BrowserWindow: electron.FakeWindow
}))

const devUrl = 'http://localhost:5173/'
const fileUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href
const preload = join(__dirname, '../preload/index.js')

function openWindow() {
  createMainWindow()
  const window = electron.windows.at(-1)
  if (!window) throw new Error('no window was created')
  return window
}

function navigationHandler(window: ReturnType<typeof openWindow>, name: string): NavigationHandler {
  const call = window.webContents.on.mock.calls.find(([event]) => event === name)
  if (!call) throw new Error(`no ${name} handler was registered`)
  return call[1]
}

function attemptNavigation(handler: NavigationHandler, url: string) {
  const preventDefault = vi.fn()
  handler({ url, preventDefault })
  return preventDefault
}

describe('createMainWindow', () => {
  beforeEach(() => {
    electron.windows.length = 0
    electron.app.isPackaged = false
    vi.stubEnv('ELECTRON_RENDERER_URL', '')
    vi.stubEnv('THEWRITER_HEADLESS', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('shows the window once it is ready', () => {
    const window = openWindow()
    expect(window.options.show).toBe(false)
    expect(window.show).not.toHaveBeenCalled()
    window.handlers.get('ready-to-show')?.()
    expect(window.show).toHaveBeenCalledTimes(1)
  })

  it('opens maximized once it is ready', () => {
    const window = openWindow()
    expect(window.maximize).not.toHaveBeenCalled()
    window.handlers.get('ready-to-show')?.()
    expect(window.maximize).toHaveBeenCalledTimes(1)
    expect(window.maximize.mock.invocationCallOrder[0]).toBeLessThan(
      window.show.mock.invocationCallOrder[0]
    )
  })

  it('never shows or focuses the window when headless', () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    const window = openWindow()
    window.handlers.get('ready-to-show')?.()
    expect(window.options.show).toBe(false)
    expect(window.show).not.toHaveBeenCalled()
    expect(window.maximize).not.toHaveBeenCalled()
    expect(window.focus).not.toHaveBeenCalled()
    expect(window.restore).not.toHaveBeenCalled()
  })

  it('creates the window with the secure preferences and the preload script', () => {
    const window = openWindow()
    expect(window.options.webPreferences).toEqual({ ...SECURE_WEB_PREFERENCES, preload })
  })

  it('keeps the secure preferences and runs the renderer at full speed when headless', () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    const window = openWindow()
    expect(window.loadURL).toHaveBeenCalledTimes(1)
    expect(window.options.webPreferences).toEqual({
      ...SECURE_WEB_PREFERENCES,
      backgroundThrottling: false,
      preload
    })
  })

  it('loads the built renderer without a header hook when there is no dev server', () => {
    const window = openWindow()
    expect(getAppUrl()).toBe(fileUrl)
    expect(window.loadURL).toHaveBeenCalledWith(fileUrl)
    expect(window.webContents.session.webRequest.onHeadersReceived).not.toHaveBeenCalled()
  })

  it('ignores the dev server variable when packaged', () => {
    electron.app.isPackaged = true
    vi.stubEnv('ELECTRON_RENDERER_URL', devUrl)
    const window = openWindow()
    expect(getAppUrl()).toBe(fileUrl)
    expect(window.loadURL).toHaveBeenCalledWith(fileUrl)
    expect(window.webContents.session.webRequest.onHeadersReceived).not.toHaveBeenCalled()
    const handler = navigationHandler(window, 'will-navigate')
    expect(attemptNavigation(handler, devUrl)).toHaveBeenCalledTimes(1)
  })

  it('loads the dev server and adds the dev policy to its responses', () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', devUrl)
    const window = openWindow()
    expect(getAppUrl()).toBe(devUrl)
    expect(window.loadURL).toHaveBeenCalledWith(devUrl)
    const { onHeadersReceived } = window.webContents.session.webRequest
    expect(onHeadersReceived).toHaveBeenCalledTimes(1)
    const listener: HeadersListener = onHeadersReceived.mock.calls[0][0]
    const callback = vi.fn()
    listener({ responseHeaders: { 'X-Existing': ['kept'] } }, callback)
    expect(callback).toHaveBeenCalledWith({
      responseHeaders: {
        'X-Existing': ['kept'],
        'Content-Security-Policy': [buildCsp({ dev: true })]
      }
    })
  })

  it('denies every request to open a window', () => {
    const window = openWindow()
    expect(window.webContents.setWindowOpenHandler).toHaveBeenCalledTimes(1)
    const handler = window.webContents.setWindowOpenHandler.mock.calls[0][0]
    expect(handler({ url: 'https://example.com/' })).toEqual({ action: 'deny' })
    expect(handler({ url: fileUrl })).toEqual({ action: 'deny' })
  })

  describe.each(['will-navigate', 'will-redirect'])('%s', (name) => {
    it('blocks an external url', () => {
      const handler = navigationHandler(openWindow(), name)
      expect(attemptNavigation(handler, 'https://example.com/')).toHaveBeenCalledTimes(1)
    })

    it('allows a url inside the built app', () => {
      const handler = navigationHandler(openWindow(), name)
      expect(attemptNavigation(handler, fileUrl)).not.toHaveBeenCalled()
    })

    it('allows the dev server origin and blocks others in development', () => {
      vi.stubEnv('ELECTRON_RENDERER_URL', devUrl)
      const handler = navigationHandler(openWindow(), name)
      expect(attemptNavigation(handler, `${devUrl}page`)).not.toHaveBeenCalled()
      expect(attemptNavigation(handler, 'https://example.com/')).toHaveBeenCalledTimes(1)
    })
  })
})
