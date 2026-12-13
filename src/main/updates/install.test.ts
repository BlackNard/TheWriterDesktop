import { describe, expect, it, vi } from 'vitest'
import { isInstalledCopy, prepareForInstall, type PrepareOptions } from './install'
import { UpdateBlocked } from './updateService'

function options(patch: Partial<PrepareOptions> = {}) {
  const defaults = {
    hide: vi.fn<PrepareOptions['hide']>(),
    allowClose: vi.fn<PrepareOptions['allowClose']>(),
    flush: vi.fn<PrepareOptions['flush']>(async () => 'saved'),
    backup: vi.fn<PrepareOptions['backup']>(async () => ({ ok: true, file: 'backup.db' }))
  }
  return { ...defaults, ...patch } as typeof defaults
}

describe('preparing an install', () => {
  it('takes the window away, saves, backs up, saves again and only then lets it close', async () => {
    const made = options()
    await prepareForInstall(made)
    const order = [
      made.hide.mock.invocationCallOrder[0],
      made.flush.mock.invocationCallOrder[0],
      made.backup.mock.invocationCallOrder[0],
      made.flush.mock.invocationCallOrder[1],
      made.allowClose.mock.invocationCallOrder[0]
    ]
    expect(order).toEqual([...order].sort((a, b) => a! - b!))
    expect(made.flush).toHaveBeenCalledTimes(2)
  })

  it('does not let the window close when the second save fails', async () => {
    const made = options()
    made.flush.mockResolvedValueOnce('saved').mockResolvedValueOnce('timeout')
    await expect(prepareForInstall(made)).rejects.toEqual(new UpdateBlocked('save'))
    expect(made.allowClose).not.toHaveBeenCalled()
  })

  it.each(['failed', 'timeout'] as const)('stops without a backup when saving %s', async (bad) => {
    const made = options({ flush: vi.fn(async () => bad) })
    await expect(prepareForInstall(made)).rejects.toEqual(new UpdateBlocked('save'))
    expect(made.backup).not.toHaveBeenCalled()
  })

  it('stops when the backup fails', async () => {
    const made = options({ backup: vi.fn(async () => ({ ok: false as const, error: 'disk full' })) })
    await expect(prepareForInstall(made)).rejects.toEqual(new UpdateBlocked('backup'))
  })

  it('stops when the backup throws', async () => {
    const made = options({
      backup: vi.fn(async () => {
        throw new Error('locked')
      })
    })
    await expect(prepareForInstall(made)).rejects.toEqual(new UpdateBlocked('backup'))
  })
})

describe('installed copy', () => {
  it('is one with an uninstaller beside it', () => {
    const exists = vi.fn((path: string) => path.endsWith('Uninstall TheWriter.exe'))
    expect(isInstalledCopy('C:/Programs/TheWriter/TheWriter.exe', exists)).toBe(true)
    expect(exists.mock.calls[0]![0].replaceAll('\\', '/')).toBe(
      'C:/Programs/TheWriter/Uninstall TheWriter.exe'
    )
  })

  it('is not one without it', () => {
    expect(isInstalledCopy('C:/Builds/TheWriter.exe', () => false)).toBe(false)
  })
})
