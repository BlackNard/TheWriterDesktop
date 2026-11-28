import { app, Menu, type BrowserWindow } from 'electron'
import { mkdirSync } from 'node:fs'
import { getUserDataOverride, isHeadless } from './launchOptions'
import { createMainWindow } from './window'

let mainWindow: BrowserWindow | null = null

function openMainWindow(): void {
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function focusMainWindow(): void {
  if (isHeadless(process.env) || !mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
}

function applyUserDataOverride(): void {
  const folder = getUserDataOverride(process.env)
  if (!folder) return
  mkdirSync(folder, { recursive: true })
  app.setPath('userData', folder)
}

applyUserDataOverride()
Menu.setApplicationMenu(null)

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', focusMainWindow)
  app.on('ready', openMainWindow)
} else {
  app.quit()
}
