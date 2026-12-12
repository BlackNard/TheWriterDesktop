import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { obfuscateFont, woffToSfnt } from './fontEmbed'

const FONTS = join(__dirname, '../../../node_modules/@fontsource')
const literata = readFileSync(join(FONTS, 'literata/files/literata-latin-400-normal.woff'))
const naskh = readFileSync(join(FONTS, 'noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff'))

function checksum(data: Buffer, skip?: number): number {
  const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)])
  let sum = 0
  for (let at = 0; at < padded.length; at += 4) {
    if (skip !== undefined && at === skip) continue
    sum = (sum + padded.readUInt32BE(at)) >>> 0
  }
  return sum
}

describe('woffToSfnt', () => {
  it.each([
    ['Literata', literata],
    ['Noto Naskh Arabic', naskh]
  ])('turns %s into a font file with intact tables', (_name, woff) => {
    const sfnt = woffToSfnt(woff)
    const count = sfnt.readUInt16BE(4)
    expect(count).toBe(woff.readUInt16BE(12))
    expect([0x00010000, 0x4f54544f]).toContain(sfnt.readUInt32BE(0))
    expect(sfnt.readUInt32BE(0)).toBe(woff.readUInt32BE(4))
    let previous = ''
    for (let index = 0; index < count; index += 1) {
      const at = 12 + index * 16
      const tag = sfnt.subarray(at, at + 4).toString('latin1')
      expect(tag > previous).toBe(true)
      previous = tag
      const offset = sfnt.readUInt32BE(at + 8)
      const length = sfnt.readUInt32BE(at + 12)
      expect(offset % 4).toBe(0)
      const data = sfnt.subarray(offset, offset + length)
      const expected = sfnt.readUInt32BE(at + 4)
      expect(checksum(data, tag === 'head' ? 8 : undefined)).toBe(expected)
    }
    expect(sfnt.length % 4).toBe(0)
  })

  it('refuses something that is not a WOFF file', () => {
    expect(() => woffToSfnt(Buffer.from('not a font at all, really not one'))).toThrow()
  })
})

describe('obfuscateFont', () => {
  const key = '{3F2504E0-4F89-41D3-9A0C-0305E82C3301}'
  const font = woffToSfnt(literata)

  it('changes only the first 32 bytes and undoes itself', () => {
    const hidden = obfuscateFont(font, key)
    expect(hidden.subarray(0, 32).equals(font.subarray(0, 32))).toBe(false)
    expect(hidden.subarray(32).equals(font.subarray(32))).toBe(true)
    expect(obfuscateFont(hidden, key).equals(font)).toBe(true)
  })

  it('mixes the key in reverse order', () => {
    const hidden = obfuscateFont(Buffer.alloc(32), key)
    const bytes = Buffer.from('3F2504E04F8941D39A0C0305E82C3301', 'hex')
    expect([...hidden.subarray(0, 16)]).toEqual([...bytes].reverse())
    expect(hidden.subarray(16).equals(hidden.subarray(0, 16))).toBe(true)
  })

  it('refuses a key that is not a GUID', () => {
    expect(() => obfuscateFont(font, 'abc')).toThrow()
  })
})
