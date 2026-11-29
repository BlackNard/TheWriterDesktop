import { WriterError } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { held } from '../workspace/testWorkspace'
import {
  discardSaves,
  flushSave,
  pendingValue,
  queueSave,
  resetSaves,
  retrySaves,
  useSaveStatus
} from './autosave'
import { flushPendingEdits } from './flush'

const status = (key: string) => useSaveStatus.getState().states[key] ?? 'saved'
const broken = () => Promise.reject(new WriterError('internal', 'disk'))

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  resetSaves()
  vi.useRealTimers()
})

describe('queueSave', () => {
  it('waits for a pause and saves only the latest value', async () => {
    const save = vi.fn(async (_value: string) => {})
    queueSave('a', 'H', save)
    await vi.advanceTimersByTimeAsync(500)
    queueSave('a', 'Hi', save)
    expect(status('a')).toBe('pending')
    expect(pendingValue('a')).toBe('Hi')
    await vi.advanceTimersByTimeAsync(799)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save.mock.calls).toEqual([['Hi']])
    expect(status('a')).toBe('saved')
    expect(pendingValue('a')).toBeUndefined()
  })

  it('saves during continuous typing at least every five seconds', async () => {
    const save = vi.fn(async (_value: number) => {})
    for (let key = 0; key < 12; key += 1) {
      queueSave('a', key, save)
      await vi.advanceTimersByTimeAsync(500)
    }
    expect(save.mock.calls.length).toBe(1)
    expect(save.mock.calls[0][0]).toBeGreaterThanOrEqual(9)
  })

  it('never runs two saves of one thing at once and saves what arrived meanwhile', async () => {
    const first = held<void>()
    const save = vi.fn((value: string) => (value === 'one' ? first.promise : Promise.resolve()))
    queueSave('a', 'one', save)
    await vi.advanceTimersByTimeAsync(800)
    expect(status('a')).toBe('saving')
    queueSave('a', 'two', save)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(pendingValue('a')).toBe('two')
    first.release()
    await vi.advanceTimersByTimeAsync(800)
    expect(save.mock.calls).toEqual([['one'], ['two']])
    expect(status('a')).toBe('saved')
  })
})

describe('typing while a save runs', () => {
  it('waits for the next pause instead of saving back to back', async () => {
    const first = held<void>()
    const save = vi.fn((value: string) => (value === 'one' ? first.promise : Promise.resolve()))
    queueSave('a', 'one', save)
    await vi.advanceTimersByTimeAsync(800)
    queueSave('a', 'two', save)
    first.release()
    await vi.advanceTimersByTimeAsync(799)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(2)
  })
})

describe('failures', () => {
  it('keeps the text, says so, and retries with growing pauses until it works', async () => {
    const save = vi
      .fn<(value: string) => Promise<void>>()
      .mockImplementationOnce(broken)
      .mockImplementationOnce(broken)
      .mockImplementation(async () => {})
    queueSave('a', 'text', save)
    await vi.advanceTimersByTimeAsync(800)
    expect(status('a')).toBe('failed')
    expect(pendingValue('a')).toBe('text')
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3999)
    expect(save).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(3)
    expect(status('a')).toBe('saved')
  })

  it('keeps saying it failed while newer text waits', async () => {
    const save = vi.fn(broken)
    queueSave('a', 'text', save)
    await vi.advanceTimersByTimeAsync(800)
    queueSave('a', 'more', save)
    expect(status('a')).toBe('failed')
    expect(pendingValue('a')).toBe('more')
  })

  it('tries again at once when asked', async () => {
    const save = vi.fn<(value: string) => Promise<void>>().mockImplementationOnce(broken)
    save.mockImplementation(async () => {})
    queueSave('a', 'text', save)
    await vi.advanceTimersByTimeAsync(800)
    await retrySaves()
    expect(status('a')).toBe('saved')
  })

  it('gives up on something that no longer exists', async () => {
    const save = vi.fn(() => Promise.reject(new WriterError('not_found', 'gone')))
    queueSave('a', 'text', save)
    await vi.advanceTimersByTimeAsync(800)
    expect(status('a')).toBe('saved')
    expect(pendingValue('a')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
  })
})

describe('flushing', () => {
  it('saves everything at once when the window closes', async () => {
    const save = vi.fn(async (_value: string) => {})
    queueSave('a', 'one', save)
    queueSave('b', 'two', save)
    await flushPendingEdits()
    expect(save.mock.calls).toEqual([['one'], ['two']])
  })

  it('waits for a running save and then saves the newer text', async () => {
    const first = held<void>()
    const save = vi.fn((value: string) => (value === 'one' ? first.promise : Promise.resolve()))
    queueSave('a', 'one', save)
    await vi.advanceTimersByTimeAsync(800)
    queueSave('a', 'two', save)
    const flushed = flushPendingEdits()
    first.release()
    await flushed
    expect(save.mock.calls).toEqual([['one'], ['two']])
  })

  it('reports a failed save to the closing window and keeps the text', async () => {
    queueSave('a', 'text', broken)
    await expect(flushPendingEdits()).rejects.toThrow('disk')
    expect(pendingValue('a')).toBe('text')
  })

  it('also saves what is first typed while the window is closing', async () => {
    const slow = held<void>()
    queueSave('a', 'one', () => slow.promise)
    const late = vi.fn(async (_value: string) => {})
    const flushed = flushPendingEdits()
    queueSave('b', 'two', late)
    slow.release()
    await flushed
    expect(late.mock.calls).toEqual([['two']])
  })

  it('saves one thing on request', async () => {
    const save = vi.fn(async (_value: string) => {})
    queueSave('a', 'one', save)
    queueSave('b', 'two', save)
    await flushSave('a')
    expect(save.mock.calls).toEqual([['one']])
    await flushSave('unknown')
  })

  it('drops what belongs to deleted things', async () => {
    const save = vi.fn(async (_value: string) => {})
    queueSave('body:gone', 'one', save)
    queueSave('field:gone:title', 'two', save)
    queueSave('body:kept', 'three', save)
    discardSaves(['gone'])
    await flushPendingEdits()
    expect(save.mock.calls).toEqual([['three']])
  })
})
