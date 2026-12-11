import { inflateSync } from 'node:zlib'

const WOFF_SIGNATURE = 0x774f4646
const WOFF_HEADER = 44
const WOFF_ENTRY = 20
const SFNT_HEADER = 12
const SFNT_ENTRY = 16

interface Table {
  tag: Buffer
  checksum: number
  data: Buffer
}

export function woffToSfnt(woff: Buffer): Buffer {
  if (woff.length < WOFF_HEADER || woff.readUInt32BE(0) !== WOFF_SIGNATURE) {
    throw new Error('Not a WOFF font')
  }
  const flavor = woff.readUInt32BE(4)
  const count = woff.readUInt16BE(12)
  const tables: Table[] = []
  for (let index = 0; index < count; index += 1) {
    const at = WOFF_HEADER + index * WOFF_ENTRY
    const offset = woff.readUInt32BE(at + 4)
    const stored = woff.readUInt32BE(at + 8)
    const original = woff.readUInt32BE(at + 12)
    const raw = woff.subarray(offset, offset + stored)
    const data = stored < original ? inflateSync(raw) : Buffer.from(raw)
    if (data.length !== original) throw new Error('A WOFF table has the wrong size')
    tables.push({ tag: woff.subarray(at, at + 4), checksum: woff.readUInt32BE(at + 16), data })
  }
  let power = 1
  let exponent = 0
  while (power * 2 <= count) {
    power *= 2
    exponent += 1
  }
  const header = Buffer.alloc(SFNT_HEADER + count * SFNT_ENTRY)
  header.writeUInt32BE(flavor, 0)
  header.writeUInt16BE(count, 4)
  header.writeUInt16BE(power * 16, 6)
  header.writeUInt16BE(exponent, 8)
  header.writeUInt16BE(count * 16 - power * 16, 10)
  const parts: Buffer[] = [header]
  let offset = header.length
  tables.forEach((table, index) => {
    const at = SFNT_HEADER + index * SFNT_ENTRY
    table.tag.copy(header, at)
    header.writeUInt32BE(table.checksum, at + 4)
    header.writeUInt32BE(offset, at + 8)
    header.writeUInt32BE(table.data.length, at + 12)
    const padding = (4 - (table.data.length % 4)) % 4
    parts.push(table.data, Buffer.alloc(padding))
    offset += table.data.length + padding
  })
  return Buffer.concat(parts)
}

export function obfuscateFont(font: Buffer, key: string): Buffer {
  const hex = key.replace(/[{}-]/g, '')
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) throw new Error('A font key is a GUID')
  const bytes = Buffer.from(hex, 'hex').reverse()
  const out = Buffer.from(font)
  const length = Math.min(32, out.length)
  for (let index = 0; index < length; index += 1) out[index] ^= bytes[index % 16]
  return out
}
