import type { SavedBody, WritingToday } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { fakeApi } from '../testApi'
import { held } from '../workspace/testWorkspace'
import { useWritingStore } from './writingStore'

let api: ReturnType<typeof fakeApi>

const saved = (gained: number, wordsToday: number): SavedBody => ({
  sprintWords: null,
  wordCount: 0,
  updatedAt: 'now',
  gained,
  wordsToday
})
const numbers = () => {
  const { session, today, goal } = useWritingStore.getState()
  return { session, today, goal }
}

beforeEach(() => {
  api = fakeApi()
  setApi(api)
})

afterEach(() => useWritingStore.getState().reset())

describe('the writing numbers', () => {
  it('starts with nothing known', () => {
    expect(numbers()).toEqual({ session: 0, today: null, goal: 0 })
  })

  it('loads today and the goal', async () => {
    api.writing.today.mockResolvedValueOnce({ wordsToday: 40, dailyGoal: 500 })
    await useWritingStore.getState().load()
    expect(numbers()).toEqual({ session: 0, today: 40, goal: 500 })
  })

  it('adds what every save gained to the session and takes today from the save', () => {
    useWritingStore.getState().saved(saved(3, 43))
    useWritingStore.getState().saved(saved(0, 43))
    useWritingStore.getState().saved(saved(2, 45))
    expect(numbers()).toEqual({ session: 5, today: 45, goal: 0 })
  })

  it('keeps the newer total when an older answer arrives after a save', async () => {
    const answer = held<WritingToday>()
    api.writing.today.mockReturnValueOnce(answer.promise)
    const loading = useWritingStore.getState().load()
    useWritingStore.getState().saved(saved(5, 45))
    answer.release({ wordsToday: 40, dailyGoal: 500 })
    await loading
    expect(numbers()).toEqual({ session: 5, today: 45, goal: 500 })
  })

  it('keeps what it knows when today cannot be loaded', async () => {
    useWritingStore.getState().saved(saved(2, 12))
    api.writing.today.mockRejectedValueOnce(new Error('disk'))
    await useWritingStore.getState().load()
    expect(numbers()).toEqual({ session: 2, today: 12, goal: 0 })
  })
})
