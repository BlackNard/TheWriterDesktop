import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createUpdater, type AutoUpdaterLike } from './electronUpdater'

function fakeAutoUpdater() {
  const emitter = new EventEmitter()
  const auto = Object.assign(emitter, {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    allowPrerelease: true,
    checkForUpdates: vi.fn<AutoUpdaterLike['checkForUpdates']>(async () => ({
      isUpdateAvailable: true,
      updateInfo: { version: '1.1.0' }
    })),
    downloadUpdate: vi.fn<AutoUpdaterLike['downloadUpdate']>(async () => []),
    quitAndInstall: vi.fn<AutoUpdaterLike['quitAndInstall']>()
  })
  return auto
}

const log = vi.fn()

describe('electron updater', () => {
  it('writes warnings and errors to the app log', () => {
    const auto = fakeAutoUpdater() as ReturnType<typeof fakeAutoUpdater> & AutoUpdaterLike
    createUpdater(auto, log)
    auto.logger!.info('quiet')
    auto.logger!.warn('careful')
    auto.logger!.error('broken')
    expect(log.mock.calls).toEqual([['careful'], ['broken']])
  })

  it('sends no identifier of this installation', () => {
    const auto = fakeAutoUpdater() as ReturnType<typeof fakeAutoUpdater> & AutoUpdaterLike
    createUpdater(auto, log)
    expect(auto.requestHeaders).toEqual({
      'x-user-staging-id': '00000000-0000-0000-0000-000000000000'
    })
  })

  it('never downloads, installs, downgrades or takes a prerelease by itself', () => {
    const auto = fakeAutoUpdater()
    createUpdater(auto as unknown as AutoUpdaterLike, log)
    expect(auto.autoDownload).toBe(false)
    expect(auto.autoInstallOnAppQuit).toBe(false)
    expect(auto.allowDowngrade).toBe(false)
    expect(auto.allowPrerelease).toBe(false)
  })

  it('gives the newer version, or nothing when there is none', async () => {
    const auto = fakeAutoUpdater()
    const updater = createUpdater(auto as unknown as AutoUpdaterLike, log)
    await expect(updater.check()).resolves.toBe('1.1.0')
    auto.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: false,
      updateInfo: { version: '1.0.0' }
    })
    await expect(updater.check()).resolves.toBeNull()
    auto.checkForUpdates.mockResolvedValueOnce(null)
    await expect(updater.check()).resolves.toBeNull()
  })

  it('passes download progress on and stops listening afterwards', async () => {
    const auto = fakeAutoUpdater()
    auto.downloadUpdate.mockImplementationOnce(async () => {
      auto.emit('download-progress', { percent: 12.5 })
      return []
    })
    const progress = vi.fn()
    await createUpdater(auto as unknown as AutoUpdaterLike, log).download(progress)
    expect(progress).toHaveBeenCalledWith(12.5)
    expect(auto.listenerCount('download-progress')).toBe(0)
  })

  it('does not crash on an error event', () => {
    const auto = fakeAutoUpdater()
    createUpdater(auto as unknown as AutoUpdaterLike, log)
    expect(() => auto.emit('error', new Error('offline'))).not.toThrow()
  })

  it('installs silently and reopens the app', () => {
    const auto = fakeAutoUpdater()
    createUpdater(auto as unknown as AutoUpdaterLike, log).install()
    expect(auto.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('throws when the installer reports an error at once', () => {
    const auto = fakeAutoUpdater()
    auto.quitAndInstall.mockImplementationOnce(() => {
      auto.emit('error', new Error('no update file'))
    })
    const updater = createUpdater(auto as unknown as AutoUpdaterLike, log)
    expect(() => updater.install()).toThrow('no update file')
  })
})
