import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface PendingUpdate {
  read(): string | null
  write(version: string | null): void
}

const VERSION = /^\d+\.\d+\.\d+$/

export function pendingUpdate(folder: string): PendingUpdate {
  const file = join(folder, 'pending-update.txt')
  return {
    read() {
      try {
        const version = readFileSync(file, 'utf8').trim()
        return VERSION.test(version) ? version : null
      } catch {
        return null
      }
    },
    write(version) {
      if (version === null) rmSync(file, { force: true })
      else writeFileSync(file, version)
    }
  }
}
