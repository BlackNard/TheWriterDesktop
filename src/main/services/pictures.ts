import { NOVEL_LIMITS } from '@shared/novel'
import { ValidationError } from '@shared/validation'
import type { Picture } from '../repos/libraryRepo'

export type PrepareImage = (bytes: Uint8Array) => Uint8Array | null

const SIGNATURES: [string, number[]][] = [
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['image/jpeg', [0xff, 0xd8, 0xff]]
]

function mimeOf(bytes: Uint8Array): string | null {
  const found = SIGNATURES.find(([, start]) => start.every((value, index) => bytes[index] === value))
  return found?.[0] ?? null
}

function refuse(): never {
  throw new ValidationError('Choose a PNG or JPEG picture of at most 10 MB')
}

export function toPicture(raw: unknown, prepare: PrepareImage): Picture {
  if (!(raw instanceof Uint8Array) || raw.length > NOVEL_LIMITS.coverBytes || !mimeOf(raw)) refuse()
  const bytes = prepare(raw)
  const mime = bytes && mimeOf(bytes)
  if (!bytes || !mime) refuse()
  return { mime, bytes }
}

export function dataUrl(picture: Picture): string {
  return `data:${picture.mime};base64,${Buffer.from(picture.bytes).toString('base64')}`
}
