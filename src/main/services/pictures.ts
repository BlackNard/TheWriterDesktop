import { NOVEL_LIMITS } from '@shared/novel'
import { ValidationError } from '@shared/validation'
import type { Picture } from '../repos/libraryRepo'

export type PrepareImage = (bytes: Uint8Array) => Uint8Array | null

export interface Size {
  width: number
  height: number
}

const MOST_PIXELS = 50_000_000
const LONGEST_SIDE = 20_000

const SIGNATURES: [string, number[]][] = [
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['image/jpeg', [0xff, 0xd8, 0xff]]
]

function mimeOf(bytes: Uint8Array): string | null {
  const found = SIGNATURES.find(([, start]) => start.every((value, index) => bytes[index] === value))
  return found?.[0] ?? null
}

function number(bytes: Uint8Array, at: number, length: number): number {
  return bytes.subarray(at, at + length).reduce((total, value) => total * 256 + value, 0)
}

function pngSize(bytes: Uint8Array): Size | null {
  if (bytes.length < 24) return null
  return { width: number(bytes, 16, 4), height: number(bytes, 20, 4) }
}

const startsFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)

function jpegSize(bytes: Uint8Array): Size | null {
  let at = 2
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]
    if (marker === 0xff) at += 1
    else if (startsFrame(marker)) {
      return { height: number(bytes, at + 5, 2), width: number(bytes, at + 7, 2) }
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) at += 2
    else at += 2 + number(bytes, at + 2, 2)
  }
  return null
}

function fitsMemory(size: Size | null): boolean {
  if (!size) return false
  const { width, height } = size
  const sides = [width, height].every((side) => side > 0 && side <= LONGEST_SIDE)
  return sides && width * height <= MOST_PIXELS
}

export function fitWithin(size: Size, limit: Size): Size {
  const scale = Math.min(1, limit.width / size.width, limit.height / size.height)
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale))
  }
}

function refuse(): never {
  throw new ValidationError('Choose a PNG or JPEG picture of at most 10 MB')
}

export function toPicture(raw: unknown, prepare: PrepareImage): Picture {
  if (!(raw instanceof Uint8Array) || raw.length > NOVEL_LIMITS.coverBytes) refuse()
  const kind = mimeOf(raw)
  if (!kind || !fitsMemory(kind === 'image/png' ? pngSize(raw) : jpegSize(raw))) refuse()
  const bytes = prepare(raw)
  const mime = bytes && mimeOf(bytes)
  if (!bytes || !mime) refuse()
  return { mime, bytes }
}

export function dataUrl(picture: Picture): string {
  return `data:${picture.mime};base64,${Buffer.from(picture.bytes).toString('base64')}`
}
