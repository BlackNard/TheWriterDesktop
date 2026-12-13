import { describe, expect, it, vi } from 'vitest'
import { UpdateBlocked, UpdateService, type Updater } from './updateService'

function fakeUpdater() {
  return {
    check: vi.fn<Updater['check']>(async () => '1.1.0'),
    download: vi.fn<Updater['download']>(async () => {}),
    install: vi.fn<Updater['install']>()
  }
}

function setup(updater: ReturnType<typeof fakeUpdater> | null = fakeUpdater()) {
  const prepare = vi.fn(async () => {})
  const report = vi.fn<(context: string, error: unknown) => void>()
  const restore = vi.fn()
  const pending = { read: vi.fn((): string | null => null), write: vi.fn() }
  const make = () =>
    new UpdateService({ current: '1.0.0', updater, prepare, restore, pending, report })
  return {
    service: make(),
    make,
    updater: updater as ReturnType<typeof fakeUpdater>,
    prepare,
    restore,
    pending,
    report
  }
}

const settled = () => new Promise((done) => setTimeout(done, 0))

async function ready() {
  const made = setup()
  await made.service.check()
  made.service.download()
  await settled()
  return made
}

describe('update service', () => {
  it('starts idle with the running version and checks nothing by itself', () => {
    const { service, updater } = setup()
    expect(service.state()).toEqual({
      current: '1.0.0',
      status: 'idle',
      version: null,
      percent: 0,
      problem: null
    })
    expect(updater.check).not.toHaveBeenCalled()
  })

  it('is unsupported without an updater and stays so', async () => {
    const { service } = setup(null)
    expect(service.state().status).toBe('unsupported')
    await expect(service.check()).resolves.toMatchObject({ status: 'unsupported' })
    expect(service.download().status).toBe('unsupported')
    await expect(service.install()).resolves.toMatchObject({ status: 'unsupported' })
  })

  it('reports a newer version', async () => {
    const { service } = setup()
    await expect(service.check()).resolves.toMatchObject({
      status: 'available',
      version: '1.1.0'
    })
  })

  it('reports that the app is current', async () => {
    const { service, updater } = setup()
    updater.check.mockResolvedValueOnce(null)
    await expect(service.check()).resolves.toMatchObject({ status: 'current', version: null })
  })

  it('reports a failed check and can check again', async () => {
    const { service, updater, report } = setup()
    updater.check.mockRejectedValueOnce(new Error('offline'))
    await expect(service.check()).resolves.toMatchObject({ status: 'idle', problem: 'check' })
    expect(report).toHaveBeenCalledOnce()
    await expect(service.check()).resolves.toMatchObject({ status: 'available', problem: null })
  })

  it('downloads only what a check found', () => {
    const { service, updater } = setup()
    expect(service.download().status).toBe('idle')
    expect(updater.download).not.toHaveBeenCalled()
  })

  it('shows progress while downloading and ignores a second request', async () => {
    const { service, updater } = setup()
    let finish = () => {}
    updater.download.mockImplementationOnce((progress) => {
      progress(41.6)
      return new Promise<void>((done) => {
        finish = done
      })
    })
    await service.check()
    expect(service.download()).toMatchObject({ status: 'downloading', percent: 42 })
    service.download()
    await expect(service.check()).resolves.toMatchObject({ status: 'downloading' })
    expect(updater.download).toHaveBeenCalledOnce()
    finish()
    await settled()
    expect(service.state()).toMatchObject({ status: 'ready', percent: 100 })
  })

  it('keeps the version after a failed download', async () => {
    const { service, updater } = setup()
    updater.download.mockRejectedValueOnce(new Error('cut off'))
    await service.check()
    service.download()
    await settled()
    expect(service.state()).toMatchObject({
      status: 'available',
      version: '1.1.0',
      problem: 'download'
    })
  })

  it('does not install before the download is done', async () => {
    const { service, updater, prepare } = setup()
    await service.check()
    await service.install()
    expect(prepare).not.toHaveBeenCalled()
    expect(updater.install).not.toHaveBeenCalled()
  })

  it('saves and backs up before installing', async () => {
    const { service, updater, prepare } = await ready()
    await expect(service.install()).resolves.toMatchObject({ status: 'installing' })
    expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(
      updater.install.mock.invocationCallOrder[0]!
    )
  })

  it.each(['save', 'backup'] as const)('does not install when the %s fails', async (problem) => {
    const { service, updater, prepare } = await ready()
    prepare.mockRejectedValueOnce(new UpdateBlocked(problem))
    await expect(service.install()).resolves.toMatchObject({ status: 'ready', problem })
    expect(updater.install).not.toHaveBeenCalled()
  })

  it('stays ready when the installer cannot start', async () => {
    const { service, updater } = await ready()
    updater.install.mockImplementationOnce(() => {
      throw new Error('blocked')
    })
    await expect(service.install()).resolves.toMatchObject({
      status: 'ready',
      problem: 'install'
    })
  })

  it('gives the window back when preparing or installing fails', async () => {
    const { service, updater, prepare, restore } = await ready()
    prepare.mockRejectedValueOnce(new UpdateBlocked('save'))
    await service.install()
    updater.install.mockImplementationOnce(() => {
      throw new Error('blocked')
    })
    await service.install()
    expect(restore).toHaveBeenCalledTimes(2)
    await service.install()
    expect(restore).toHaveBeenCalledTimes(2)
  })

  it('notes the version it is installing, and forgets it when that fails at once', async () => {
    const { service, updater, pending } = await ready()
    updater.install.mockImplementationOnce(() => {
      throw new Error('blocked')
    })
    await service.install()
    expect(pending.write.mock.calls).toEqual([['1.1.0'], [null]])
  })

  it.each([
    ['1.1.0', 'install'],
    ['1.0.0', null]
  ] as const)('after installing %s reports the problem %s', (noted, problem) => {
    const { pending, make } = setup()
    pending.read.mockReturnValue(noted)
    expect(make().state()).toMatchObject({ status: 'idle', problem })
    expect(pending.write).toHaveBeenCalledWith(null)
  })

  it('installs even when the note cannot be written', async () => {
    const { service, updater, pending } = await ready()
    pending.write.mockImplementation(() => {
      throw new Error('disk full')
    })
    await service.install()
    expect(updater.install).toHaveBeenCalledOnce()
  })

  it('installs once however often it is asked', async () => {
    const { service, updater } = await ready()
    await Promise.all([service.install(), service.install()])
    expect(updater.install).toHaveBeenCalledOnce()
  })
})
