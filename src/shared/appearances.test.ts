import { describe, expect, it } from 'vitest'
import { appearsIn, matcherFor } from './appearances'
import { foldForSearch } from './text'

const found = (body: string, ...names: string[]) => appearsIn(foldForSearch(body), matcherFor(names))

describe('appearsIn', () => {
  it('finds a whole word in any case', () => {
    expect(found('Then MARA left.', 'Mara')).toBe(true)
  })

  it('does not match inside another word', () => {
    expect(found('Samaranda is far', 'Mara')).toBe(false)
    expect(found('Marat came', 'Mara')).toBe(false)
  })

  it('matches any of several names', () => {
    expect(found('The captain waved', 'Mara', 'Captain')).toBe(true)
  })

  it('matches names of several words and punctuation next to them', () => {
    expect(found('He met (Old Harbour), then slept.', 'Old Harbour')).toBe(true)
  })

  it('ignores names that are too short or empty', () => {
    expect(found('a b c', 'a', ' ')).toBe(false)
    expect(matcherFor([])).toBeNull()
  })

  it('treats special characters in a name literally', () => {
    expect(found('Mr. X (the) one', 'Mr. X (the)')).toBe(true)
    expect(found('Mrs X', 'Mr. X')).toBe(false)
  })

  it('finds Arabic names, with and without the article and one-letter prefixes', () => {
    expect(found('رأت ماريت البحر', 'ماريت')).toBe(true)
    expect(found('ذهبت لماريت', 'ماريت')).toBe(true)
    expect(found('قالت الماريت', 'ماريت')).toBe(true)
    expect(found('رأت ماريتا', 'ماريت')).toBe(false)
  })

  it('ignores diacritics in the text and the name', () => {
    expect(found('رأت مَارِيت البحر', 'ماريت')).toBe(true)
    expect(found('Zoë ran', 'Zoe')).toBe(true)
  })
})
