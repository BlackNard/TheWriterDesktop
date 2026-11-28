import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const appHandlers = new Map<string, () => void>()
  const window = {
    on: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
    isMinimized: vi.fn(() => true)
  }
  return {
    appHandlers,
    window,
    app: {
      setPath: vi.fn(),
      requestSingleInstanceLock: vi.fn(() => true),
      quit: vi.fn(),
      on: vi.fn((event: string, handler: () => void) => {
        appHandlers.set(event, handler)
      })
    },
    setApplicationMenu: vi.fn(),
    mkdirSync: vi.fn()
  }
})

vi.mock('electron', () => ({
  app: mocks.app,
  Menu: { setApplicationMenu: mocks.setApplicationMenu }
}))
vi.mock('node:fs', () => ({ mkdirSync: mocks.mkdirSync }))
vi.mock('./window', () => ({ createMainWindow: () => mocks.window }))

async function startMain() {
  await import('./index')
}

function launchSecondInstance() {
  mocks.appHandlers.get('ready')?.()
  mocks.appHandlers.get('second-instance')?.()
}

describe('main process startup', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    mocks.appHandlers.clear()
    vi.stubEnv('THEWRITER_HEADLESS', '')
    vi.stubEnv('THEWRITER_USER_DATA', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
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

  it('keeps the default user data folder without the override', async () => {
    await startMain()
    expect(mocks.app.setPath).not.toHaveBeenCalled()
    expect(mocks.mkdirSync).not.toHaveBeenCalled()
  })

  it('removes the default application menu', async () => {
    await startMain()
    expect(mocks.setApplicationMenu).toHaveBeenCalledWith(null)
  })

  it('restores and focuses the window on a second launch', async () => {
    await startMain()
    launchSecondInstance()
    expect(mocks.window.restore).toHaveBeenCalledTimes(1)
    expect(mocks.window.focus).toHaveBeenCalledTimes(1)
  })

  it('leaves the window hidden on a second launch when headless', async () => {
    vi.stubEnv('THEWRITER_HEADLESS', '1')
    await startMain()
    launchSecondInstance()
    expect(mocks.window.show).not.toHaveBeenCalled()
    expect(mocks.window.restore).not.toHaveBeenCalled()
    expect(mocks.window.focus).not.toHaveBeenCalled()
  })

  it('quits when another instance holds the lock', async () => {
    mocks.app.requestSingleInstanceLock.mockReturnValueOnce(false)
    await startMain()
    expect(mocks.app.quit).toHaveBeenCalledTimes(1)
    expect(mocks.appHandlers.size).toBe(0)
  })
})
