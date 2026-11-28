const MAX_TITLE_LENGTH = 200

export class ValidationError extends Error {
  readonly code = 'validation'

  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeTitle(raw: unknown): string {
  if (typeof raw !== 'string') throw new ValidationError('Title must be text')
  const title = raw.trim()
  const length = [...title].length
  if (length === 0 || length > MAX_TITLE_LENGTH) {
    throw new ValidationError(`Title must be 1 to ${MAX_TITLE_LENGTH} characters`)
  }
  return title
}
