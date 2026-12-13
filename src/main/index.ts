import { VaultService } from './vault/vaultService'
import { MusicService } from './music/musicService'
import { chooseAudioFiles, reserveMusicScheme, serveMusic } from './music/protocol'
import { existsSync } from 'node:fs'
import { autoUpdater } from 'electron-updater'
import { createUpdater, type AutoUpdaterLike } from './updates/electronUpdater'
import { isInstalledCopy, prepareForInstall } from './updates/install'
import { pendingUpdate } from './updates/pendingUpdate'
import { UpdateService } from './updates/updateService'
import { join } from 'node:path'
import { ExportService } from './export/exportService'
import pageCss from '../renderer/src/theme/page.css?raw'
import { embeddedFonts, fileChoices, printFonts } from './export/fileChoices'
import { app, dialog, ipcMain, Menu, session, shell, BrowserWindow } from 'electron'
import { mkdirSync } from 'node:fs'
import { inspect } from 'node:util'
import { detectLanguage } from '@shared/language'
import type { BackupResult, Language } from '@shared/types'
import { createBackup, listBackups, pruneBackups } from './backup'
import { bootstrap } from './bootstrap'
import {
  createBackupTracker,
  guardClose,
  requestFlush,
  type CloseControl,
  type CloseProblem
} from './closeGuard'
import { closeQuestion } from './closeMessages'
import type { Db } from './db/db'
import type { SprintService } from './services/sprintService'
import { buildHandlers, type HandlerDeps } from './ipc/handlers'
import { registerIpc } from './ipc/register'
import { getUserDataFolder, isHeadless } from './launchOptions'
import { blockDictionaryDownloads, denyPermissions, hardenContents } from './security'
import { appendLog } from './logFile'
import { startupMessage, type StartupFailureReason } from './startupMessages'
import { shrinkGalleryPicture, shrinkPicture } from './shrinkPicture'
import { createMainWindow, getAppUrl } from './window'

let mainWindow: BrowserWindow | null = null
let database: Db | null = null
let sprints: SprintService | null = null
let quitting = false
let closeControl: CloseControl | null = null

const FLUSH_TIMEOUT_MS = 5000
const BACKUP_TIMEOUT_MS = 15000
const backupTracker = createBackupTracker()

function readLanguage(language: () => Language): Language {
  try {
    return language()
  } catch (error) {
    logError('could not read the language setting', error)
    return detectLanguage(currentLocale())
  }
}

async function confirmClose(
  window: BrowserWindow,
  language: () => Language,
  problem: CloseProblem
): Promise<boolean> {
  if (isHeadless(process.env)) {
    process.stderr.write(`TheWriter closed with an unfinished ${problem}
`)
    return true
  }
  const { response } = await dialog.showMessageBox(
    window,
    closeQuestion(readLanguage(language), problem)
  )
  return response === 1
}

function openMainWindow(language: () => Language): void {
  const window = createMainWindow()
  mainWindow = window
  closeControl = guardClose(window, {
    flush: () => requestFlush(ipcMain, window, getAppUrl(), FLUSH_TIMEOUT_MS),
    backupsBusy: () => backupTracker.busy(),
    backupsIdle: () => backupTracker.idle(),
    backupTimeoutMs: BACKUP_TIMEOUT_MS,
    confirmClose: (problem) => confirmClose(window, language, problem)
  })
  window.on('closed', () => {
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
  record(`${context}: ${inspect(error)}`)
}

function record(line: string): void {
  try {
    appendLog(app.getPath('userData'), line)
  } catch (error) {
    process.stderr.write(`TheWriter could not write its log: ${inspect(error)}\n`)
  }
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

function endSprint(): void {
  const running = sprints
  sprints = null
  try {
    running?.close()
  } catch (error) {
    logError('could not end the writing sprint', error)
  }
}

function currentLocale(): string {
  return app.getLocale() || (app.getPreferredSystemLanguages()[0] ?? '')
}

function abortStartup(reason: StartupFailureReason, detail: string, backupsDir?: string): void {
  closeDatabase()
  record(`startup failed (${reason}): ${detail}`)
  const { title, body } = startupMessage(currentLocale(), {
    reason,
    detail,
    backupsDir
  })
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
    runNow() {
      const now = new Date()
      return backupTracker.track(
        createBackup(db, dir, 'manual', now).then((result) => {
          pruneBackups(dir, now)
          return result
        })
      )
    },
    list: () => listBackups(dir),
    async openFolder() {
      const problem = await shell.openPath(dir)
      if (problem) throw new Error(`Cannot open ${dir}: ${problem}`)
    }
  }
}

function updateService(db: Db, backupsDir: string): UpdateService {
  const supported =
    app.isPackaged && !isHeadless(process.env) && isInstalledCopy(app.getPath('exe'), existsSync)
  return new UpdateService({
    current: app.getVersion(),
    updater: supported
      ? createUpdater(autoUpdater as unknown as AutoUpdaterLike, (line) =>
          record(`update: ${line}`)
        )
      : null,
    prepare: () =>
      prepareForInstall({
        hide: () => mainWindow?.hide(),
        allowClose: () => closeControl?.allow(),
        flush: async () =>
          mainWindow
            ? requestFlush(ipcMain, mainWindow, getAppUrl(), FLUSH_TIMEOUT_MS)
            : 'failed',
        backup: () => backupBeforeUpdate(db, backupsDir)
      }),
    restore: () => {
      closeControl?.rearm()
      if (!isHeadless(process.env)) mainWindow?.show()
    },
    pending: pendingUpdate(app.getPath('userData')),
    report: logError
  })
}

function backupBeforeUpdate(db: Db, dir: string): Promise<BackupResult> {
  const now = new Date()
  return backupTracker.track(
    createBackup(db, dir, 'preupdate', now).then((result) => {
      pruneBackups(dir, now)
      return result
    })
  )
}

async function start(): Promise<void> {
  let backupsDir: string | undefined
  try {
    blockDictionaryDownloads(session.defaultSession)
    denyPermissions(session.defaultSession)
    const result = await bootstrap({
      userDataDir: app.getPath('userData'),
      locale: app.getLocale(),
      prepareImage: shrinkPicture,
      prepareGalleryImage: shrinkGalleryPicture,
      report: logError
    })
    if (!result.ok) {
      abortStartup(result.kind, result.detail, result.backupsDir)
      return
    }
    database = result.db
    for (const warning of result.warnings) record(`startup warning: ${warning}`)
    backupsDir = result.paths.backupsDir
    if (quitting) {
      closeDatabase()
      return
    }
    const music = new MusicService(
      result.db,
      join(result.paths.assetsDir, 'music'),
      chooseAudioFiles
    )
    serveMusic((id) => music.fileOf(id))
    const files = fileChoices(
      () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    )
    const backups = backupsIn(result.db, backupsDir)
    const handlers = buildHandlers({
      updates: updateService(result.db, result.paths.backupsDir),
      music,
      vault: new VaultService(result.db, result.services, () => files.folder()),
      ...result.services,
      exports: new ExportService(
        result.db,
        result.services,
        files,
        printFonts,
        { css: pageCss, fonts: embeddedFonts }
      ),
      backups,
      warnings: () => result.warnings,
      onInternalError: (error) => logError('internal error', error)
    })
    registerIpc(ipcMain, handlers, getAppUrl())
    sprints = result.services.sprints
    openMainWindow(() => result.services.settings.get().language)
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

  reserveMusicScheme()
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  app.on('second-instance', focusMainWindow)
  app.on('web-contents-created', (_event, contents) => hardenContents(contents))
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    quitting = true
    endSprint()
    closeDatabase()
  })
  app.on('ready', () => void start())
}

launch()
