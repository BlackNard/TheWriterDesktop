import { app, dialog, ipcMain, Menu, session, shell, type BrowserWindow } from 'electron'
import { mkdirSync } from 'node:fs'
import { inspect } from 'node:util'
import { createBackup, listBackups, pruneBackups } from './backup'
import { bootstrap } from './bootstrap'
import type { Db } from './db/db'
import { buildHandlers, type HandlerDeps } from './ipc/handlers'
import { registerIpc } from './ipc/register'
import { getUserDataFolder, isHeadless } from './launchOptions'
import { blockDictionaryDownloads } from './security'
import { startupMessage, type StartupFailureReason } from './startupMessages'
import { createMainWindow, getAppUrl } from './window'

let mainWindow: BrowserWindow | null = null
let database: Db | null = null
let quitting = false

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

function applyUserDataFolder(): void {
  const folder = getUserDataFolder(process.env, app.isPackaged, () => app.getPath('userData'))
  if (!folder) return
  mkdirSync(folder, { recursive: true })
  app.setPath('userData', folder)
}

function logError(context: string, error: unknown): void {
  process.stderr.write(`TheWriter ${context}: ${inspect(error)}\n`)
}

function closeDatabase(): void {
  const open = database
  database = null
  try {
    open?.close()
  } catch (error) {
    logError('could not close the library', error)
  }
}

function currentLocale(): string {
  return app.getLocale() || (app.getPreferredSystemLanguages()[0] ?? '')
}

function abortStartup(reason: StartupFailureReason, detail: string, backupsDir?: string): void {
  closeDatabase()
  const { title, body } = startupMessage(currentLocale(), { reason, detail, backupsDir })
  if (isHeadless(process.env)) {
    process.stderr.write(`${title} (${reason}): ${body}\n`)
    app.exit(1)
    return
  }
  dialog.showErrorBox(title, body)
  app.quit()
}

function backupsIn(db: Db, dir: string): HandlerDeps['backups'] {
  return {
    async runNow() {
      const now = new Date()
      const result = await createBackup(db, dir, 'manual', now)
      pruneBackups(dir, now)
      return result
    },
    list: () => listBackups(dir),
    async openFolder() {
      const problem = await shell.openPath(dir)
      if (problem) throw new Error(`Cannot open ${dir}: ${problem}`)
    }
  }
}

async function start(): Promise<void> {
  let backupsDir: string | undefined
  try {
    blockDictionaryDownloads(session.defaultSession)
    const result = await bootstrap({
      userDataDir: app.getPath('userData'),
      locale: app.getLocale()
    })
    if (!result.ok) {
      abortStartup(result.kind, result.detail, result.backupsDir)
      return
    }
    database = result.db
    backupsDir = result.paths.backupsDir
    if (quitting) {
      closeDatabase()
      return
    }
    const handlers = buildHandlers({
      ...result.services,
      backups: backupsIn(result.db, backupsDir),
      warnings: () => result.warnings,
      onInternalError: (error) => logError('internal error', error)
    })
    registerIpc(ipcMain, handlers, getAppUrl())
    openMainWindow()
  } catch (error) {
    abortStartup('unexpected', inspect(error), backupsDir)
  }
}

function launch(): void {
  try {
    applyUserDataFolder()
  } catch (error) {
    abortStartup('user-data', inspect(error))
    return
  }
  Menu.setApplicationMenu(null)

  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  app.on('second-instance', focusMainWindow)
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    quitting = true
    closeDatabase()
  })
  app.on('ready', () => void start())
}

launch()
