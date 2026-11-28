import { NotFoundError } from './errors'

export function requireId(raw: unknown): string {
  if (typeof raw !== 'string') throw new NotFoundError('An id must be text')
  return raw
}
