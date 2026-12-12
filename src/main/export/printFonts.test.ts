import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { printFonts } from './fileChoices'

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-fonts-'))
  for (const name of [
    'ibm-plex-sans-latin-400-normal-AAAA.woff2',
    'literata-latin-400-normal-BBBB.woff2',
    'literata-latin-400-italic-BBBB.woff2',
    'literata-latin-700-normal-BBBB.woff2',
    'literata-latin-700-italic-BBBB.woff2',
    'noto-naskh-arabic-arabic-400-normal-CCCC.woff2',
    'noto-naskh-arabic-arabic-700-normal-CCCC.woff2'
  ]) {
    writeFileSync(join(folder, name), name)
  }
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('printFonts', () => {
  it('declares the six page faces from the bundled files', () => {
    const css = printFonts(folder)
    expect(css.match(/font-family: 'Page'/g)).toHaveLength(6)
    expect(css.match(/font-style: italic/g)).toHaveLength(2)
    expect(css.match(/unicode-range/g)).toHaveLength(2)
    expect(css).toContain(Buffer.from('literata-latin-700-italic-BBBB.woff2').toString('base64'))
  })

  it('gives nothing when the font folder is missing', () => {
    expect(printFonts(join(folder, 'nope'))).toBe('')
  })
})
