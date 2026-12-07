import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const LOG_LIMIT = 512 * 1024

export function appendLog(userDataDir: string, line: string, now = new Date()): void {
  const folder = join(userDataDir, 'logs')
  const file = join(folder, 'thewriter.log')
  mkdirSync(folder, { recursive: true })
  if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > LOG_LIMIT) {
    renameSync(file, `${file}.old`)
  }
  appendFileSync(file, `${now.toISOString()} ${line}\n`)
}
