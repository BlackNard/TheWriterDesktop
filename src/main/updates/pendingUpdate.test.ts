import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pendingUpdate } from './pendingUpdate'

let folder = ''

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-pending-'))
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('pending update note', () => {
  it('keeps the version until it is cleared', () => {
    const note = pendingUpdate(folder)
    expect(note.read()).toBeNull()
    note.write('1.1.0')
    expect(pendingUpdate(folder).read()).toBe('1.1.0')
    note.write(null)
    expect(note.read()).toBeNull()
  })

  it('ignores a note that is not a version', () => {
    writeFileSync(join(folder, 'pending-update.txt'), 'nonsense')
    expect(pendingUpdate(folder).read()).toBeNull()
  })
})
