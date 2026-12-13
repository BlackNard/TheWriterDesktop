import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CloseOptions } from './closeGuard'
import type { HandlerDeps } from './ipc/handlers'

const mocks = vi.hoisted(() => {
  const appHandlers = new Map<string, () => void>()
  const window = {
    on: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
    isMinimized: vi.fn(() => true),
    hide: vi.fn()
  }
  const guardClose = vi.fn()
  const requestFlush = vi.fn()
  return {
    appHandlers,
    window,
    guardClose,
    requestFlush,
    showMessageBox: vi.fn(),
    app: {
      isPackaged: true,
      setPath: vi.fn(),
      getVersion: vi.fn(() => '1.0.0'),
      getPath: vi.fn((_name: string) => 'C:\\data'),
      getLocale: vi.fn(() => 'ar-EG'),
      getPreferredSystemLanguages: vi.fn(() => ['en-US']),
      requestSingleInstanceLock: vi.fn(() => true),
      quit: vi.fn(),
      exit: vi.fn(),
      on: vi.fn((event: string, handler: () => void) => {
        appHandlers.set(event, handler)
      })
    },
    setApplicationMenu: vi.fn(),
    showErrorBox: vi.fn(),
    openPath: vi.fn(async (_path: string) => ''),
    ipcMain: { handle: vi.fn() },
    setDictionaryUrl: vi.fn(),
    mkdirSync: vi.fn(),
    existsSync: vi.fn(() => false),
    autoUpdater: { on: vi.fn() },
    createMainWindow: vi.fn(),
    bootstrap: vi.fn(),
    buildHandlers: vi.fn(),
    registerIpc: vi.fn(),
    createBackup: vi.fn(),
    listBackups: vi.fn(),
    pruneBackups: vi.fn()
  }
})

vi.mock('./updates/pendingUpdate', () => ({
  pendingUpdate: () => ({ read: () => null, write: vi.fn() })
}))
vi.mock('./logFile', () => ({ appendLog: vi.fn() }))

vi.mock('electron', () => ({
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  app: mocks.app,
  Menu: { setApplicationMenu: mocks.setApplicationMenu },
  dialog: {
    showErrorBox: mocks.showErrorBox,
    showMessageBox: mocks.showMessageBox
  },
  shell: { openPath: mocks.openPath },
  ipcMain: mocks.ipcMain,
  session: {
    defaultSession: {
      setSpellCheckerDictionaryDownloadURL: mocks.setDictionaryUrl,
      webRequest: { onBeforeSendHeaders: vi.fn() },
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn()
    }
  }
}))
vi.mock('node:fs', () => ({ mkdirSync: mocks.mkdirSync, existsSync: mocks.existsSync }))
vi.mock('electron-updater', () => ({ autoUpdater: mocks.autoUpdater }))
vi.mock('./window', () => ({
  createMainWindow: mocks.createMainWindow,
  getAppUrl: () => 'file:///app/index.html'
}))
vi.mock('./bootstrap', () => ({ bootstrap: mocks.bootstrap }))
vi.mock('./ipc/handlers', () => ({ buildHandlers: mocks.buildHandlers }))
vi.mock('./ipc/register', () => ({ registerIpc: mocks.registerIpc }))
vi.mock('./closeGuard', async (original) => ({
  ...(await original<typeof import('./closeGuard')>()),
  guardClose: mocks.guardClose,
  requestFlush: mocks.requestFlush
}))
vi.mock('./backup', () => ({
  createBackup: mocks.createBackup,
  listBackups: mocks.listBackups,
  pruneBackups: mocks.pruneBackups
}))

const backupsDir = join('C:\\data', 'backups')
const db = { close: vi.fn() }
const sprints = { close: vi.fn() }
const services = {
  sprints,
  projects: {},
  workspace: {},
  settings: { get: () => ({ language: 'ar', theme: 'system' }) }
}
const success = {
  ok: true,
  db,
  services,
  warnings: ['The daily backup failed'],
  paths: { backupsDir, assetsDir: backupsDir }
}
const failure = {
  ok: false,
  kind: 'corrupt',
  detail: 'file is not a database',
  backupsDir
}
const handlerTable = { table: true }

let stderr: string[]

function emit(event: string): void {
  mocks.appHandlers.get(event)?.()
}

async function settle(): Promise<void> {
  await new Promise((done) => setImmediate(done))
}

async function startMain() {
  await import('./index')
}

async function startReady() {
  await startMain()
  emit('ready')
  await settle()
}

function holdBootstrap(): (result: unknown) => Promise<void> {
  let release: (result: unknown) => void = () => {}
  mocks.bootstrap.mockReturnValueOnce(
    new Promise((done) => {
      release = done
    })
  )
  return async (result) => {
    release(result)
    await settle()
  }
}

function handlerDeps(): HandlerDeps {
  return mocks.buildHandlers.mock.calls[0][0] as HandlerDeps
}

describe('main process startup', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    mocks.appHandlers.clear()
    mocks.app.isPackaged = true
    mocks.app.getPath.mockReturnValue('C:\\data')
    mocks.app.getVersion.mockReturnValue('1.0.0')
    mocks.existsSync.mockReturnValue(false)
    mocks.app.getLocale.mockReturnValue('ar-EG')
    mocks.app.getPreferredSystemLanguages.mockReturnValue(['en-US'])
    mocks.app.requestSingleInstanceLock.mockReturnValue(true)
    mocks.app.on.mockImplementation((event, handler) => {
      mocks.appHandlers.set(event, handler)
    })
    mocks.window.isMinimized.mockReturnValue(true)
    mocks.createMainWindow.mockReturnValue(mocks.window)
    mocks.bootstrap.mockResolvedValue(success)
    mocks.buildHandlers.mockReturnValue(handlerTable)
    mocks.openPath.mockResolvedValue('')
    stderr = []
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr.push(String(chunk))
      return true
    })
    vi.stubEnv('THEWRITER_HEADLESS', '')
    vi.stubEnv('THEWRITER_USER_DATA', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it.each([
    ['an installed copy', true, '', 'idle'],
    ['a copy without an uninstaller', false, '', 'unsupported'],
    ['a headless run', true, '1', 'unsupported']
  ] as const)('offers updates to %s as %s', async (_name, installed, headless, status) => {
    mocks.existsSync.mockReturnValue(installed)
    vi.stubEnv('THEWRITER_HEADLESS', headless)
    await startReady()
    expect(handlerDeps().updates.state()).toMatchObject({ current: '1.0.0', status })
  })

  it('takes the window away to install and gives it back when saving fails', async () => {
    const release = { allow: vi.fn(), rearm: vi.fn() }
    mocks.guardClose.mockReturnValue(release)
    mocks.existsSync.mockReturnValue(true)
    const handlers: Record<string, (value?: unknown) => void> = {}
    mocks.autoUpdater.on.mockImplementation((event: string, handler: () => void) => {
      handlers[event] = handler
    })
    Object.assign(mocks.autoUpdater, {
      checkForUpdates: vi.fn(async () => ({
        isUpdateAvailable: true,
        updateInfo: { version: '1.1.0' }
      })),
      downloadUpdate: vi.fn(async () => []),
      removeListener: vi.fn(),
      quitAndInstall: vi.fn()
    })
    mocks.requestFlush.mockResolvedValue('failed')
    await startReady()
    const { updates } = handlerDeps()
    await updates.check()
    updates.download()
    await settle()
    await expect(updates.install()).resolves.toMatchObject({ status: 'ready', problem: 'save' })
    expect(mocks.window.hide).toHaveBeenCalledOnce()
    expect(mocks.window.show).toHaveBeenCalledOnce()
    expect(release.rearm).toHaveBeenCalledOnce()
    expect(release.allow).not.toHaveBeenCalled()
  })

  it('moves user data to the override folder before taking the instance lock', async () => {
    const folder = resolve('override-data')
    vi.stubEnv('THEWRITER_USER_DATA', folder)
    await startMain()
    expect(mocks.mkdirSync).toHaveBeenCalledWith(folder, { recursive: true })
    expect(mocks.app.setPath).toHaveBeenCalledWith('userData', folder)
    expect(mocks.app.setPath.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.app.requestSingleInstanceLock.mock.invocationCallOrder[0]
    )
  })

  it('resolves a relative override folder', async () => {
    vi.stubEnv('THEWRITER_USER_DATA', 'relative-data')
    await startMain()
    expect(mocks.app.setPath).toHaveBeenCalledWith('userData', resolve('relative-data'))
  })

  it('keeps the default user data folder when packaged without the override', async () => {
    await startMain()
    expect(mocks.app.setPath).not.toHaveBeenCalled()
    expect(mocks.mkdirSync).not.toHaveBeenCalled()
  })

  it('moves an unpackaged run to the development folder before taking the instance lock', async () => {
    mocks.app.isPackaged = false
    mocks.app.getPath.mockReturnValue(join('C:\\roaming', 'TheWriter'))
    const folder = join('C:\\roaming', 'TheWriter-dev')
    await startMain()
    expect(mocks.app.getPath).toHaveBeenCalledWith('userData')
    expect(mocks.mkdirSync).toHaveBeenCalledWith(folder, { recursive: true })
    expect(mocks.app.setPath).toHaveBeenCalledWith('userData', folder)
    expect(mocks.app.setPath.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.app.requestSingleInstanceLock.mock.invocationCallOrder[0]
    )
  })

  it('prefers the override to the development folder', async () => {
    mocks.app.isPackaged = false
    const folder = resolve('override-data')
    vi.stubEnv('THEWRITER_USER_DATA', folder)
    await startMain()
    expect(mocks.app.setPath.mock.calls).toEqual([['userData', folder]])
  })

  it('never falls back to the installed library when the development folder is unusable', async () => {
    mocks.app.isPackaged = false
    mocks.mkdirSync.mockImplementation(() => {
      throw new Error('EEXIST: unusable')
    })
    await startMain()
    expect(mocks.app.requestSingleInstanceLock).not.toHaveBeenCalled()
    expect(mocks.appHandlers.has('ready')).toBe(false)
    expect(mocks.showErrorBox).toHaveBeenCalledTimes(1)
    expect(mocks.app.quit).toHaveBeenCalledTimes(1)
  })

  it('removes the default application menu', async () => {
    await startMain()
    expect(mocks.setApplicationMenu).toHaveBeenCalledWith(null)
  })

  it('starts from the user data folder with the system locale', async () => {
    await startReady()
    expect(mocks.app.getPath).toHaveBeenCalledWith('userData')
    expect(mocks.bootstrap).toHaveBeenCalledWith({
      userDataDir: 'C:\\data',
      locale: 'ar-EG',
      prepareImage: expect.any(Function),
      prepareGalleryImage: expect.any(Function),
      report: expect.any(Function)
    })
  })

  it('blocks dictionary downloads as soon as the app is ready', async () => {
    await startMain()
    expect(mocks.setDictionaryUrl).not.toHaveBeenCalled()
    emit('ready')
    expect(mocks.setDictionaryUrl).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\//))
    expect(mocks.setDictionaryUrl.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.bootstrap.mock.invocationCallOrder[0]
    )
  })

  it('registers the bridge before creating the window', async () => {
    await startReady()
    expect(mocks.registerIpc).toHaveBeenCalledWith(
      mocks.ipcMain,
      handlerTable,
      'file:///app/index.html'
    )
    expect(mocks.createMainWindow).toHaveBeenCalledTimes(1)
    expect(mocks.registerIpc.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.createMainWindow.mock.invocationCallOrder[0]
    )
    expect(handlerDeps()).toMatchObject(services)
    expect(handlerDeps().warnings()).toEqual(['The daily backup failed'])
    expect(mocks.showErrorBox).not.toHaveBeenCalled()
    expect(mocks.app.quit).not.toHaveBeenCalled()
    expect(mocks.app.exit).not.toHaveBeenCalled()
  })

  it('writes internal errors to stderr', async () => {
    await startReady()
    handlerDeps().onInternalError?.(new Error('boom detail'))
    expect(stderr.join('')).toContain('boom detail')
  })

  it('makes a manual backup and then prunes', async () => {
    const made = { ok: true, file: 'manual.db' }
    mocks.createBackup.mockResolvedValue(made)
    await startReady()
    await expect(handlerDeps().backups.runNow()).resolves.toEqual(made)
    expect(mocks.createBackup).toHaveBeenCalledWith(db, backupsDir, 'manual', expect.any(Date))
    expect(mocks.pruneBackups).toHaveBeenCalledWith(backupsDir, mocks.createBackup.mock.calls[0][3])
    expect(mocks.createBackup.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.pruneBackups.mock.invocationCallOrder[0]
    )
  })

  it('lists the backups folder', async () => {
    mocks.listBackups.mockReturnValue(['one'])
    await startReady()
    expect(handlerDeps().backups.list()).toEqual(['one'])
    expect(mocks.listBackups).toHaveBeenCalledWith(backupsDir)
  })

  it('opens the backups folder', async () => {
    await startReady()
    await expect(handlerDeps().backups.openFolder()).resolves.toBeUndefined()
    expect(mocks.openPath).toHaveBeenCalledWith(backupsDir)
  })

  it('fails when the backups folder cannot be opened', async () => {
    mocks.openPath.mockResolvedValue('Failed to open path')
    await startReady()
    await expect(handlerDeps().backups.openFolder()).rejects.toThrow('Failed to open path')
  })

  it.each([
    ['en-US', 'TheWriter could not start', 'Your library file is missing', 'Backups folder:'],
    ['ar-EG', 'تعذّر تشغيل TheWriter', 'ملف مكتبتك مفقود', 'مجلد النسخ الاحتياطية:']
  ])(
    'shows the problem in %s with the backups folder, then quits',
    async (locale, title, explanation, label) => {
      mocks.app.getLocale.mockReturnValue(locale)
      mocks.bootstrap.mockResolvedValue(failure)
      await startReady()
      expect(mocks.showErrorBox).toHaveBeenCalledTimes(1)
      const [shownTitle, content] = mocks.showErrorBox.mock.calls[0]
      expect(shownTitle).toContain(title)
      expect(content).toContain(explanation)
      expect(content).toContain(label)
      expect(content).toContain(backupsDir)
      expect(content).toContain('file is not a database')
      expect(mocks.app.quit).toHaveBeenCalledTimes(1)
      expect(mocks.showErrorBox.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.app.quit.mock.invocationCallOrder[0]
      )
      expect(mocks.registerIpc).not.toHaveBeenCalled()
      expect(mocks.createMainWindow).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['en-US', 'TheWriter could not start', 'Your library file is missing'],
    ['ar-EG', 'تعذّر تشغيل TheWriter', 'ملف مكتبتك مفقود']
  ])(
    'writes a headless %s failure to stderr and exits non-zero without a dialog',
    async (locale, title, explanation) => {
      vi.stubEnv('THEWRITER_HEADLESS', '1')
      mocks.app.getLocale.mockReturnValue(locale)
      mocks.bootstrap.mockResolvedValue(failure)
      await startReady()
      expect(stderr.join('')).toContain(title)
      expect(stderr.join('')).toContain('(corrupt)')
      expect(stderr.join('')).toContain(explanation)
      expect(stderr.join('')).toContain('file is not a database')
      expect(stderr.join('')).toContain(backupsDir)
      expect(mocks.app.exit).toHaveBeenCalledWith(1)
      expect(mocks.showErrorBox).not.toHaveBeenCalled()
      expect(mocks.createMainWindow).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['en-US', 'TheWriter could not start', 'Something unexpected went wrong'],
    ['ar-EG', 'تعذّر تشغيل TheWriter', 'حدث خطأ غير متوقع']
  ])(
    'explains in %s when startup throws before there is a result',
    async (locale, title, explanation) => {
      mocks.app.getLocale.mockReturnValue(locale)
      mocks.bootstrap.mockRejectedValue(new Error('early boom'))
      await startReady()
      const [shownTitle, content] = mocks.showErrorBox.mock.calls[0]
      expect(shownTitle).toContain(title)
      expect(content).toContain(explanation)
      expect(content).toContain('early boom')
    }
  )

  it.each([
    ['ar-JO', 'تعذّر تشغيل TheWriter', 'تعذّر تجهيز مجلد مكتبتك'],
    ['en-US', 'TheWriter could not start', 'The folder for your library could not be prepared']
  ])(
    'uses the preferred system language %s while the locale is not yet known',
    async (preferred, title, explanation) => {
      vi.stubEnv('THEWRITER_USER_DATA', 'unusable')
      mocks.app.getLocale.mockReturnValue('')
      mocks.app.getPreferredSystemLanguages.mockReturnValue([preferred])
      mocks.mkdirSync.mockImplementation(() => {
        throw new Error('EEXIST: unusable')
      })
      await startMain()
      const [shownTitle, content] = mocks.showErrorBox.mock.calls[0]
      expect(shownTitle).toContain(title)
      expect(content).toContain(explanation)
      expect(content).toContain('EEXIST')
    }
  )

  it.each<[string, number, () => void]>([
    ['bootstrap rejects', 0, () => mocks.bootstrap.mockRejectedValue(new Error('late boom'))],
    [
      'the bridge cannot be registered',
      1,
      () =>
        mocks.registerIpc.mockImplementation(() => {
          throw new Error('late boom')
        })
    ],
    [
      'the window cannot be created',
      1,
      () =>
        mocks.createMainWindow.mockImplementation(() => {
          throw new Error('late boom')
        })
    ]
  ])('reports a failure when %s', async (_name, closes, arrange) => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    arrange()
    await startReady()
    expect(stderr.join('')).toContain('late boom')
    expect(mocks.app.exit).toHaveBeenCalledWith(1)
    expect(mocks.showErrorBox).not.toHaveBeenCalled()
    expect(db.close).toHaveBeenCalledTimes(closes)
  })

  it.each(['', '1'])(
    'stops without touching other data when the override folder is unusable (headless "%s")',
    async (headless) => {
      vi.stubEnv('THEWRITER_HEADLESS', headless)
      vi.stubEnv('THEWRITER_USER_DATA', 'unusable')
      mocks.mkdirSync.mockImplementation(() => {
        throw new Error('EEXIST: unusable')
      })
      await startMain()
      expect(mocks.app.requestSingleInstanceLock).not.toHaveBeenCalled()
      expect(mocks.appHandlers.has('ready')).toBe(false)
      if (headless) {
        expect(stderr.join('')).toContain('EEXIST')
        expect(mocks.app.exit).toHaveBeenCalledWith(1)
        expect(mocks.showErrorBox).not.toHaveBeenCalled()
      } else {
        expect(mocks.showErrorBox).toHaveBeenCalledTimes(1)
        expect(mocks.app.quit).toHaveBeenCalledTimes(1)
      }
    }
  )

  it('creates no window early on a second launch or activation during startup', async () => {
    const finish = holdBootstrap()
    await startReady()
    expect(() => {
      emit('second-instance')
      emit('activate')
    }).not.toThrow()
    expect(mocks.createMainWindow).not.toHaveBeenCalled()
    await finish(success)
    expect(mocks.createMainWindow).toHaveBeenCalledTimes(1)
  })

  it('closes the database and creates no window when quit during startup', async () => {
    const finish = holdBootstrap()
    await startReady()
    emit('will-quit')
    await finish(success)
    expect(db.close).toHaveBeenCalledTimes(1)
    expect(mocks.registerIpc).not.toHaveBeenCalled()
    expect(mocks.createMainWindow).not.toHaveBeenCalled()
  })

  it('closes the database once on quit', async () => {
    await startReady()
    expect(db.close).not.toHaveBeenCalled()
    emit('will-quit')
    emit('will-quit')
    expect(db.close).toHaveBeenCalledTimes(1)
  })

  it('ends the open writing sprint once, before the database closes', async () => {
    await startReady()
    expect(sprints.close).not.toHaveBeenCalled()
    emit('will-quit')
    emit('will-quit')
    expect(sprints.close).toHaveBeenCalledTimes(1)
    expect(sprints.close.mock.invocationCallOrder[0]).toBeLessThan(
      db.close.mock.invocationCallOrder[0]
    )
  })

  it('still closes the database when the sprint cannot be ended', async () => {
    sprints.close.mockImplementationOnce(() => {
      throw new Error('sprint boom')
    })
    await startReady()
    expect(() => emit('will-quit')).not.toThrow()
    expect(db.close).toHaveBeenCalledTimes(1)
    expect(stderr.join('')).toContain('sprint boom')
  })

  it('reports a database that cannot be closed without throwing', async () => {
    db.close.mockImplementationOnce(() => {
      throw new Error('close boom')
    })
    await startReady()
    expect(() => emit('will-quit')).not.toThrow()
    expect(stderr.join('')).toContain('close boom')
  })

  function closeOptions(): CloseOptions {
    return mocks.guardClose.mock.calls[0][1] as CloseOptions
  }

  it('guards the window so closing flushes first', async () => {
    await startReady()
    expect(mocks.guardClose).toHaveBeenCalledWith(mocks.window, expect.any(Object))
    await closeOptions().flush()
    expect(mocks.requestFlush).toHaveBeenCalledWith(
      mocks.ipcMain,
      mocks.window,
      'file:///app/index.html',
      5000
    )
    expect(closeOptions().backupTimeoutMs).toBe(15000)
  })

  it('holds the close while a manual backup runs', async () => {
    let finish: (result: unknown) => void = () => {}
    mocks.createBackup.mockReturnValue(new Promise((done) => (finish = done)))
    await startReady()
    const running = handlerDeps().backups.runNow()
    let idle = false
    const waiting = closeOptions()
      .backupsIdle()
      .then(() => (idle = true))
    await settle()
    expect(idle).toBe(false)
    finish({ ok: true, file: 'manual.db' })
    await running
    await waiting
    expect(idle).toBe(true)
  })

  it.each([
    [0, false],
    [1, true]
  ])('asks in the app language and maps button %s to close %s', async (response, close) => {
    mocks.showMessageBox.mockResolvedValue({ response })
    await startReady()
    await expect(closeOptions().confirmClose('save')).resolves.toBe(close)
    const [, options] = mocks.showMessageBox.mock.calls[0]
    expect(options).toMatchObject({ defaultId: 0, cancelId: 0 })
    expect(options.buttons).toEqual(['إبقاء التطبيق مفتوحًا', 'الإغلاق على أي حال'])
  })

  it('still asks when the language setting cannot be read', async () => {
    mocks.showMessageBox.mockResolvedValue({ response: 0 })
    const read = vi.spyOn(services.settings, 'get').mockImplementation(() => {
      throw new Error('disk')
    })
    await startReady()
    await expect(closeOptions().confirmClose('save')).resolves.toBe(false)
    expect(mocks.showMessageBox).toHaveBeenCalledTimes(1)
    read.mockRestore()
  })

  it('logs and closes without a dialog when headless', async () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    await startReady()
    await expect(closeOptions().confirmClose('backup')).resolves.toBe(true)
    expect(mocks.showMessageBox).not.toHaveBeenCalled()
    expect(stderr.join('')).toContain('backup')
  })

  it('quits when every window is closed', async () => {
    await startReady()
    emit('window-all-closed')
    expect(mocks.app.quit).toHaveBeenCalledTimes(1)
  })

  it('restores and focuses the window on a second launch', async () => {
    await startReady()
    emit('second-instance')
    expect(mocks.window.restore).toHaveBeenCalledTimes(1)
    expect(mocks.window.focus).toHaveBeenCalledTimes(1)
  })

  it('leaves the window hidden on a second launch when headless', async () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    await startReady()
    emit('second-instance')
    expect(mocks.window.show).not.toHaveBeenCalled()
    expect(mocks.window.restore).not.toHaveBeenCalled()
    expect(mocks.window.focus).not.toHaveBeenCalled()
  })

  it('quits when another instance holds the lock', async () => {
    mocks.app.requestSingleInstanceLock.mockReturnValue(false)
    await startMain()
    expect(mocks.app.quit).toHaveBeenCalledTimes(1)
    expect(mocks.appHandlers.size).toBe(0)
  })
})
