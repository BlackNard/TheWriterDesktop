import { describe, expect, it } from 'vitest'
import { answeredCount, fieldKeys, fieldLimit, namesOf, PROFILE_FIELDS, PROFILE_LIMITS, QUESTIONS } from './profiles'

describe('profile fields', () => {
  it('has fields for every kind with unique keys', () => {
    for (const fields of Object.values(PROFILE_FIELDS)) {
      const keys = fields.map((field) => field.key)
      expect(keys.length).toBeGreaterThan(0)
      expect(new Set(keys).size).toBe(keys.length)
    }
    expect(fieldKeys('character')).toContain('role')
  })

  it('limits long fields more loosely than short ones', () => {
    expect(fieldLimit('character', 'role')).toBe(PROFILE_LIMITS.short)
    expect(fieldLimit('character', 'background')).toBe(PROFILE_LIMITS.long)
    expect(fieldLimit('character', 'unknown')).toBe(PROFILE_LIMITS.short)
  })

  it('asks questions of characters and places, none of terms', () => {
    expect(QUESTIONS.character.length).toBeGreaterThan(5)
    expect(QUESTIONS.location.length).toBeGreaterThan(2)
    expect(QUESTIONS.term).toEqual([])
    for (const keys of Object.values(QUESTIONS)) expect(new Set(keys).size).toBe(keys.length)
  })

  it('counts answers that hold more than spaces', () => {
    expect(answeredCount('character', { fear: 'Fire', secret: '   ', other: 'x' })).toBe(1)
    expect(answeredCount('term', { fear: 'Fire' })).toBe(0)
  })

  it('splits aliases at commas, Arabic commas, semicolons and lines', () => {
    expect(namesOf('Mari, Rit ; ماري،ريتا\nMa')).toEqual(['Mari', 'Rit', 'ماري', 'ريتا', 'Ma'])
    expect(namesOf('  ')).toEqual([])
  })
})
