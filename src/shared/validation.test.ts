import { describe, expect, it } from 'vitest'
import { normalizeTitle, ValidationError } from './validation'

describe('normalizeTitle', () => {
  it('trims and keeps Arabic and emoji exactly', () => {
    expect(normalizeTitle('  مرحبا 😀  ')).toBe('مرحبا 😀')
  })

  it.each([
    ['an empty string', ''],
    ['only spaces', '   '],
    ['only mixed whitespace', '\t\n 　'],
    ['a number', 42],
    ['undefined', undefined],
    ['null', null],
    ['an object', {}],
    ['201 characters', 'a'.repeat(201)],
    ['201 emoji', '😀'.repeat(201)]
  ])('rejects %s', (_name, raw) => {
    expect(() => normalizeTitle(raw)).toThrow(ValidationError)
  })

  it.each([
    ['one character', 'a'],
    ['200 characters', 'a'.repeat(200)],
    ['200 emoji, counted as code points', '😀'.repeat(200)]
  ])('accepts %s', (_name, title) => {
    expect(normalizeTitle(title)).toBe(title)
  })

  it('measures the length after trimming', () => {
    const title = 'a'.repeat(200)
    expect(normalizeTitle(`   ${title}   `)).toBe(title)
  })
})

describe('ValidationError', () => {
  it('is an Error carrying the validation code', () => {
    const error = new ValidationError('bad input')
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('validation')
    expect(error.name).toBe('ValidationError')
    expect(error.message).toBe('bad input')
  })
})
