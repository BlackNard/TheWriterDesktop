import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../..')
const config = readFileSync(join(root, 'electron-builder.yml'), 'utf8')

describe('packaging', () => {
  it.each([
    'runAsNode: false',
    'enableNodeOptionsEnvironmentVariable: false',
    'enableNodeCliInspectArguments: false',
    'onlyLoadAppFromAsar: true'
  ])('sets the fuse %s', (fuse) => {
    expect(config).toContain(fuse)
  })

  it('ships an icon', () => {
    expect(config).toContain('icon: build/icon.ico')
    expect(statSync(join(root, 'build/icon.ico')).size).toBeGreaterThan(1000)
  })
})
