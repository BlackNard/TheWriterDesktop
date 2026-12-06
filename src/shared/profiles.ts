import type { BibleType } from './types'

export interface FieldSpec {
  key: string
  long: boolean
}

const short = (key: string): FieldSpec => ({ key, long: false })
const long = (key: string): FieldSpec => ({ key, long: true })

export const PROFILE_FIELDS: Record<BibleType, readonly FieldSpec[]> = {
  character: [
    short('aliases'),
    short('role'),
    short('age'),
    long('appearance'),
    long('personality'),
    long('background'),
    long('goal'),
    long('flaw')
  ],
  location: [short('aliases'), short('kind'), long('description'), long('atmosphere'), long('history')],
  term: [short('aliases'), long('definition'), short('origin')]
}

export const QUESTIONS: Record<BibleType, readonly string[]> = {
  character: [
    'fear',
    'secret',
    'wantsMost',
    'belief',
    'strength',
    'habit',
    'childhood',
    'enemy',
    'friend',
    'ifLost',
    'changeBy'
  ],
  location: ['sounds', 'smells', 'inhabitants', 'secret', 'visitors'],
  term: []
}

export const PROFILE_LIMITS = {
  short: 200,
  long: 5000,
  answer: 5000,
  images: 20,
  caption: 200
} as const

export function fieldKeys(type: BibleType): string[] {
  return PROFILE_FIELDS[type].map((field) => field.key)
}

export function fieldLimit(type: BibleType, key: string): number {
  const field = PROFILE_FIELDS[type].find((candidate) => candidate.key === key)
  return field?.long ? PROFILE_LIMITS.long : PROFILE_LIMITS.short
}

export function answeredCount(type: BibleType, answers: Record<string, string>): number {
  return QUESTIONS[type].filter((key) => (answers[key] ?? '').trim() !== '').length
}

export function namesOf(aliases: string): string[] {
  return aliases
    .split(/[,،;؛\n]/u)
    .map((name) => name.trim())
    .filter((name) => name !== '')
}
