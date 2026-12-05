import { WriterError } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setApi } from '../api'
import { fakeApi, fakeProject } from '../testApi'
import { useSprintStore } from './sprintStore'

let api: ReturnType<typeof fakeApi>

const broken = () => new WriterError('internal', 'broken')
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const sprint = () => useSprintStore.getState().sprint

beforeEach(async () => {
  vi.useFakeTimers()
  api = fakeApi([fakeProject('p1', 'One')])
  setApi(api)
})

afterEach(() => {
  useSprintStore.getState().reset()
  vi.useRealTimers()
})

describe('loading the current sprint', () => {
  it('is tried again every 5 seconds until it succeeds', async () => {
    const running = await api.sprints.start('p1', { minutes: 15, targetWords: 0 })
    api.sprints.current.mockRejectedValueOnce(broken()).mockRejectedValueOnce(broken())
    await useSprintStore.getState().load()
    await pass(4999)
    expect(api.sprints.current).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(api.sprints.current).toHaveBeenCalledTimes(2)
    expect(sprint()).toBeNull()
    await pass(5000)
    expect(sprint()).toEqual(running)
    await pass(60_000)
    expect(api.sprints.current).toHaveBeenCalledTimes(3)
  })

  it('keeps one retry however often it is asked', async () => {
    api.sprints.current.mockRejectedValueOnce(broken()).mockRejectedValueOnce(broken())
    await useSprintStore.getState().load()
    await useSprintStore.getState().load()
    await pass(60_000)
    expect(api.sprints.current).toHaveBeenCalledTimes(3)
  })

  it('is not tried again once a sprint has been started since', async () => {
    api.sprints.current.mockRejectedValueOnce(broken())
    await useSprintStore.getState().load()
    await useSprintStore.getState().start('p1', { minutes: 15, targetWords: 0 })
    await pass(60_000)
    expect(api.sprints.current).toHaveBeenCalledTimes(1)
  })

  it('is not tried again after a reset', async () => {
    api.sprints.current.mockRejectedValueOnce(broken())
    await useSprintStore.getState().load()
    useSprintStore.getState().reset()
    await pass(60_000)
    expect(api.sprints.current).toHaveBeenCalledTimes(1)
  })
})
