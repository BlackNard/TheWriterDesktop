import { wordsOf } from './text'
import type { Direction } from './types'

const MINIMUM_WORDS = 5
const WORDS_PER_MINUTE = 238
const LONG_SENTENCE = 20
const LONG_WORD = 7

const SENTENCE_END = /[.!?\u061f\u2026]+/u
const NOT_LETTERS = /[^\p{L}]|\u0640/gu
const VOWEL_MARKS = /[\u064b-\u065f]/g

interface Measures {
  sentences: number
  paragraphs: number
  averageSentence: number
  longestSentence: number
  longSentencePercent: number
  averageWordLength: number
  richness: number
  readingMinutes: number
}

export type Readability = Measures &
  (
    | { direction: 'ltr'; ease: number; grade: number; adverbs: number }
    | { direction: 'rtl'; lix: number; longWordPercent: number; vowelMarks: number }
  )

export type EaseBand =
  | 'veryEasy'
  | 'easy'
  | 'standard'
  | 'fairlyDifficult'
  | 'difficult'
  | 'veryConfusing'

export type GradeBand = 'elementary' | 'middle' | 'high' | 'college'

export type LixBand = 'veryEasy' | 'easy' | 'standard' | 'difficult' | 'veryDifficult'

export type ReadingTime =
  | { unit: 'seconds'; seconds: number }
  | { unit: 'minutes'; minutes: number }
  | { unit: 'hours'; hours: number; minutes: number }

const oneDecimal = (value: number) => Math.round(value * 10) / 10
const percent = (part: number, whole: number) => Math.round((part / whole) * 100)
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

function lettersOf(word: string): string {
  return word.replace(NOT_LETTERS, '')
}

function syllables(word: string): number {
  const plain = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!plain) return 0
  if (plain.length <= 3) return 1
  const trimmed = plain.replace(/(?:[^laeiouy]es|[^laeiouy]ed|e)$/, '').replace(/^y/, '')
  return Math.max(1, trimmed.match(/[aeiouy]+/g)?.length ?? 1)
}

function richness(words: string[]): number {
  const compared = words.map((word) => lettersOf(word.toLowerCase())).filter((word) => word.length > 1)
  return compared.length > 0 ? percent(new Set(compared).size, compared.length) : 0
}

export function measure(text: string, direction: Direction): Readability | null {
  const composed = text.normalize('NFC')
  const words = wordsOf(composed)
  if (words.length < MINIMUM_WORDS) return null

  const lengths = composed
    .split(SENTENCE_END)
    .map((sentence) => wordsOf(sentence).length)
    .filter((length) => length > 0)
  const letters = words.map((word) => lettersOf(word).length)
  const average = words.length / lengths.length
  const measures: Measures = {
    sentences: lengths.length,
    paragraphs: composed.split('\n').filter((line) => line.trim()).length,
    averageSentence: oneDecimal(average),
    longestSentence: lengths.reduce((longest, length) => Math.max(longest, length), 0),
    longSentencePercent: percent(
      lengths.filter((length) => length > LONG_SENTENCE).length,
      lengths.length
    ),
    averageWordLength: oneDecimal(total(letters) / words.length),
    richness: richness(words),
    readingMinutes: words.length / WORDS_PER_MINUTE
  }

  if (direction === 'rtl') {
    const long = letters.filter((length) => length >= LONG_WORD).length
    const marks = composed.match(VOWEL_MARKS)?.length ?? 0
    return {
      ...measures,
      direction,
      lix: oneDecimal(average + (long / words.length) * 100),
      longWordPercent: percent(long, words.length),
      vowelMarks: oneDecimal((marks / words.length) * 100)
    }
  }

  const perWord = total(words.map(syllables)) / words.length
  const ease = oneDecimal(206.835 - 1.015 * average - 84.6 * perWord)
  const adverbs = words.filter((word) => /ly$/i.test(word.replace(/[^a-zA-Z]/g, ''))).length
  return {
    ...measures,
    direction,
    ease: Math.min(100, Math.max(0, ease)),
    grade: oneDecimal(Math.max(0, 0.39 * average + 11.8 * perWord - 15.59)),
    adverbs: oneDecimal((adverbs / words.length) * 1000)
  }
}

export function easeBand(ease: number): EaseBand {
  if (ease >= 90) return 'veryEasy'
  if (ease >= 70) return 'easy'
  if (ease >= 60) return 'standard'
  if (ease >= 50) return 'fairlyDifficult'
  if (ease >= 30) return 'difficult'
  return 'veryConfusing'
}

export function gradeBand(grade: number): GradeBand {
  if (grade <= 5) return 'elementary'
  if (grade <= 8) return 'middle'
  if (grade <= 12) return 'high'
  return 'college'
}

export function lixBand(lix: number): LixBand {
  if (lix < 25) return 'veryEasy'
  if (lix < 35) return 'easy'
  if (lix < 45) return 'standard'
  if (lix < 55) return 'difficult'
  return 'veryDifficult'
}

export function readingTime(minutes: number): ReadingTime {
  const seconds = Math.round(minutes * 60)
  if (seconds < 60) return { unit: 'seconds', seconds }
  const whole = Math.round(minutes)
  if (whole < 60) return { unit: 'minutes', minutes: whole }
  return { unit: 'hours', hours: Math.floor(whole / 60), minutes: whole % 60 }
}
