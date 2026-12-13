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

  it('reads updates from the releases of this repository', () => {
    expect(config).toMatch(/publish:\s+provider: github\s+owner: BlackNard\s+repo: TheWriterDesktop/)
  })

  it('never publishes while packaging, and ships the updater at an exact version', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    expect(manifest.scripts.package).toContain('--publish never')
    expect(manifest.dependencies['electron-updater']).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('ships an icon', () => {
    expect(config).toContain('icon: build/icon.ico')
    expect(statSync(join(root, 'build/icon.ico')).size).toBeGreaterThan(1000)
  })
})
