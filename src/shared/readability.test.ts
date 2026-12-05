import { describe, expect, it } from 'vitest'
import { easeBand, gradeBand, lixBand, measure, readingTime } from './readability'

const ENGLISH = [
  'The cat sat quietly on the mat. Was it asleep?',
  '',
  'Suddenly the dog barked loudly at every single person who walked slowly past the old wooden gate of our little green garden today\u2026 Nobody moved.'
].join('\n')

const ARABIC = 'ذَهَبَ الولد إلى المدرسة صباحاً. هل رأيت المكتبــة الكبيرة؟\nقالت المعلمات: استمعوا الولدُ…'

describe('measure', () => {
  it('has nothing to say about fewer than five words', () => {
    expect(measure('', 'ltr')).toBeNull()
    expect(measure('one two, three four!', 'ltr')).toBeNull()
    expect(measure('one two three four \u2014 ...', 'rtl')).toBeNull()
    expect(measure('one two three four five', 'ltr')).not.toBeNull()
  })

  it('measures the English reference sample', () => {
    expect(measure(ENGLISH, 'ltr')).toEqual({
      direction: 'ltr',
      sentences: 4,
      paragraphs: 2,
      averageSentence: 8.8,
      longestSentence: 23,
      longSentencePercent: 25,
      averageWordLength: 4.4,
      richness: 91,
      readingMinutes: 35 / 238,
      ease: 79.5,
      grade: 4.3,
      adverbs: 114.3
    })
  })

  it('measures the Arabic reference sample', () => {
    expect(measure(ARABIC, 'rtl')).toEqual({
      direction: 'rtl',
      sentences: 3,
      paragraphs: 2,
      averageSentence: 4.3,
      longestSentence: 5,
      longSentencePercent: 0,
      averageWordLength: 5.2,
      richness: 92,
      readingMinutes: 13 / 238,
      lix: 42.8,
      longWordPercent: 38,
      vowelMarks: 38.5
    })
  })

  it('counts a sentence of exactly twenty words as not long', () => {
    const twenty = Array.from({ length: 20 }, () => 'word').join(' ')
    expect(measure(`${twenty}. ${twenty} more.`, 'ltr')).toMatchObject({
      longestSentence: 21,
      longSentencePercent: 50
    })
  })

  it('takes a run of marks as one sentence end and ignores what holds no word', () => {
    expect(measure('Wait... what?! He said \u201cgo now.\u201d', 'ltr')).toMatchObject({ sentences: 3 })
  })

  it('counts letters alike however a hamza or an accent was typed', () => {
    const composed = 'caf\u00e9 \u0623\u0645\u0644 one two three'
    const apart = composed.normalize('NFD')
    expect(measure(apart, 'rtl')).toEqual(measure(composed, 'rtl'))
  })

  it('keeps the reading ease between 0 and 100 and the grade from going below 0', () => {
    expect(measure('a a a a a.', 'ltr')).toMatchObject({ ease: 100, grade: 0 })
    const dense = Array.from({ length: 40 }, () => 'internationalization').join(' ')
    expect(measure(dense, 'ltr')).toMatchObject({ ease: 0 })
  })
})

describe('bands', () => {
  it.each<[number, string]>([
    [90, 'veryEasy'],
    [70, 'easy'],
    [60, 'standard'],
    [50, 'fairlyDifficult'],
    [30, 'difficult'],
    [29.9, 'veryConfusing']
  ])('reads an ease of %d as %s', (score, band) => {
    expect(easeBand(score)).toBe(band)
  })

  it.each<[number, string]>([
    [5, 'elementary'],
    [8, 'middle'],
    [12, 'high'],
    [12.1, 'college']
  ])('reads a grade of %d as %s', (grade, band) => {
    expect(gradeBand(grade)).toBe(band)
  })

  it.each<[number, string]>([
    [24.9, 'veryEasy'],
    [25, 'easy'],
    [35, 'standard'],
    [45, 'difficult'],
    [55, 'veryDifficult']
  ])('reads a LIX of %d as %s', (score, band) => {
    expect(lixBand(score)).toBe(band)
  })
})

describe('readingTime', () => {
  it.each<[number, object]>([
    [35 / 238, { unit: 'seconds', seconds: 9 }],
    [0.999, { unit: 'minutes', minutes: 1 }],
    [12.4, { unit: 'minutes', minutes: 12 }],
    [59.6, { unit: 'hours', hours: 1, minutes: 0 }],
    [135.2, { unit: 'hours', hours: 2, minutes: 15 }]
  ])('reads %d minutes', (minutes, expected) => {
    expect(readingTime(minutes)).toEqual(expected)
  })
})
