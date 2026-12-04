import { describe, expect, it } from 'vitest'
import { findEntries, MOST_SHOWN } from './search'

const entry = (label: string, kind = 'Chapter') => ({ id: label, label, kind, run: () => undefined })
const labels = (query: string, names: string[]) =>
  findEntries(names.map((name) => entry(name)), query).map((found) => found.label)

describe('finding a command', () => {
  it('keeps the given order when nothing is typed', () => {
    expect(labels('  ', ['b', 'a'])).toEqual(['b', 'a'])
  })

  it('needs every typed word, in any order and case', () => {
    expect(labels('TIDE first', ['The first tide', 'The second tide'])).toEqual(['The first tide'])
  })

  it('puts a matching start before a word start before a middle', () => {
    expect(labels('port', ['Report', 'The port', 'Port of call'])).toEqual([
      'Port of call',
      'The port',
      'Report'
    ])
  })

  it('also matches the kind of an entry', () => {
    const found = findEntries([entry('Harbour', 'Novel'), entry('Harbour town')], 'novel harbour')
    expect(found.map((item) => item.label)).toEqual(['Harbour'])
  })

  it('ignores Arabic diacritics and letter variants', () => {
    expect(labels('مدينه', ['الْمَدِينَة', 'البحر'])).toEqual(['الْمَدِينَة'])
    expect(labels('احمد', ['أحمد'])).toEqual(['أحمد'])
  })

  it('shows a limited number', () => {
    const many = Array.from({ length: MOST_SHOWN + 5 }, (_, index) => `Chapter ${index}`)
    expect(labels('', many)).toHaveLength(MOST_SHOWN)
  })
})
