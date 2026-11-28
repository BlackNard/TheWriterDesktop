import { app, type BrowserWindow } from 'electron'
import { createMainWindow } from './window'

let mainWindow: BrowserWindow | null = null

function openMainWindow(): void {
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function focusMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', focusMainWindow)
  app.on('ready', openMainWindow)
} else {
  app.quit()
}
