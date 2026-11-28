import { normalizeTitle } from '@shared/validation'

export type TitleCheck = { title: string } | { problemKey: string }

export function checkTitle(raw: string): TitleCheck {
  try {
    return { title: normalizeTitle(raw) }
  } catch {
    return { problemKey: raw.trim() ? 'titleProblem.tooLong' : 'titleProblem.required' }
  }
}
