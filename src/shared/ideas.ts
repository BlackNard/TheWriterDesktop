export const IDEA_LIMIT = 10_000

const IDEA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const isIdeaId = (value: unknown): value is string =>
  typeof value === 'string' && IDEA_ID.test(value)
