import { dirname, join } from 'node:path'
import type { BackupResult } from '../../shared/types'
import type { FlushOutcome } from '../closeGuard'
import { UpdateBlocked } from './updateService'

export interface PrepareOptions {
  hide(): void
  allowClose(): void
  flush(): Promise<FlushOutcome>
  backup(): Promise<BackupResult>
}

async function save(options: PrepareOptions): Promise<void> {
  const saved = await options.flush().catch((): FlushOutcome => 'failed')
  if (saved !== 'saved') throw new UpdateBlocked('save')
}

export async function prepareForInstall(options: PrepareOptions): Promise<void> {
  options.hide()
  await save(options)
  const backup = await options.backup().catch(() => null)
  if (!backup?.ok) throw new UpdateBlocked('backup')
  await save(options)
  options.allowClose()
}

export function isInstalledCopy(exe: string, exists: (path: string) => boolean): boolean {
  return exists(join(dirname(exe), 'Uninstall TheWriter.exe'))
}
