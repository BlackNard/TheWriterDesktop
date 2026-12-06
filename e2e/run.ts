import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stopLeftovers } from './leftovers'

const VARIABLE = 'THEWRITER_E2E_ROOT'

export function runRoot(): string {
  process.env[VARIABLE] ??= mkdtempSync(join(tmpdir(), 'thewriter-e2e-run-'))
  return process.env[VARIABLE]!
}

export default function cleanUpRun(): void {
  const root = runRoot()
  const stopped = stopLeftovers(root)
  if (stopped.length > 0) console.log(`Stopped processes this test run left behind: ${stopped.join(', ')}`)
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
