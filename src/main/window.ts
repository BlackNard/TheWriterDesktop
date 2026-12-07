import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isHeadless } from './launchOptions'
import { buildCsp, isNavigationAllowed, SECURE_WEB_PREFERENCES } from './security'

function getDevServerUrl(): string | null {
  if (app.isPackaged) return null
  return process.env.ELECTRON_RENDERER_URL || null
}

export function getAppUrl(): string {
  return getDevServerUrl() ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href
}

export function createMainWindow(): BrowserWindow {
  const appUrl = getAppUrl()
  const headless = isHeadless(process.env)
  const window = new BrowserWindow({
    title: 'TheWriter',
    width: 1280,
    height: 800,
    minWidth: 760,
    minHeight: 520,
    show: false,
    webPreferences: {
      ...SECURE_WEB_PREFERENCES,
      ...(headless ? { backgroundThrottling: false } : {}),
      preload: join(__dirname, '../preload/index.js')
    }
  })
  const { webContents } = window

  if (getDevServerUrl()) {
    webContents.session.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [buildCsp({ dev: true })]
        }
      })
    })
  }

  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  webContents.on('will-navigate', (event) => {
    if (!isNavigationAllowed(event.url, appUrl)) event.preventDefault()
  })
  webContents.on('will-redirect', (event) => {
    if (!isNavigationAllowed(event.url, appUrl)) event.preventDefault()
  })

  if (!headless) {
    window.once('ready-to-show', () => {
      window.maximize()
      window.show()
    })
  }
  window.loadURL(appUrl).catch((error: unknown) => {
    console.error('The window could not load', error)
  })

  return window
}
