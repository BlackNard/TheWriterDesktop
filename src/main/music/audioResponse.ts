import { createReadStream, statSync } from 'node:fs'
import { extname } from 'node:path'
import { Readable } from 'node:stream'

const TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac'
}

const RANGE = /^bytes=(\d*)-(\d*)$/

export function audioResponse(file: string | null, range: string | null): Response {
  let size: number
  try {
    if (!file) return new Response(null, { status: 404 })
    size = statSync(file).size
  } catch {
    return new Response(null, { status: 404 })
  }
  const asked = range ? RANGE.exec(range) : null
  let start = 0
  let end = size - 1
  if (asked && (asked[1] || asked[2])) {
    if (asked[1]) {
      start = Number(asked[1])
      if (asked[2]) end = Math.min(end, Number(asked[2]))
    } else {
      start = Math.max(0, size - Number(asked[2]))
    }
    if (start > end) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    }
  }
  const headers: Record<string, string> = {
    'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(Math.max(0, end - start + 1))
  }
  if (asked) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const body = size
    ? (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream)
    : null
  return new Response(body, { status: asked ? 206 : 200, headers })
}
