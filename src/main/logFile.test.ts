import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendLog, LOG_LIMIT } from './logFile'

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-log-'))
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

const log = () => readFileSync(join(folder, 'logs', 'thewriter.log'), 'utf8')

describe('appendLog', () => {
  it('adds dated lines and sets a full log aside', () => {
    const now = new Date('2026-12-07T10:00:00Z')
    appendLog(folder, 'first', now)
    appendLog(folder, 'second', now)
    expect(log()).toBe('2026-12-07T10:00:00.000Z first\n2026-12-07T10:00:00.000Z second\n')
    writeFileSync(join(folder, 'logs', 'thewriter.log'), 'x'.repeat(LOG_LIMIT + 1))
    appendLog(folder, 'third', now)
    expect(log()).toBe('2026-12-07T10:00:00.000Z third\n')
  })
})
