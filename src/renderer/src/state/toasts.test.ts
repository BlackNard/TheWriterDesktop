import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToasts } from './toasts'

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  useToasts.getState().clear()
  vi.useRealTimers()
})

const messages = () => useToasts.getState().toasts.map((toast) => toast.message)

describe('toasts', () => {
  it('keeps a message for a few seconds, then lets it go', () => {
    useToasts.getState().show('Saved.')
    expect(messages()).toEqual(['Saved.'])
    vi.advanceTimersByTime(3999)
    expect(messages()).toEqual(['Saved.'])
    vi.advanceTimersByTime(1)
    expect(messages()).toEqual([])
  })

  it('stacks messages in the order they came and dismisses one at a time', () => {
    const { show, dismiss } = useToasts.getState()
    const first = show('One')
    show('Two')
    expect(messages()).toEqual(['One', 'Two'])
    dismiss(first)
    expect(messages()).toEqual(['Two'])
  })

  it('shows at most three at once, dropping the oldest', () => {
    const { show } = useToasts.getState()
    for (const message of ['a', 'b', 'c', 'd']) show(message)
    expect(messages()).toEqual(['b', 'c', 'd'])
  })

  it('forgets a dismissed message without a later surprise', () => {
    const { show, dismiss } = useToasts.getState()
    const id = show('One')
    dismiss(id)
    show('Two')
    vi.advanceTimersByTime(3999)
    expect(messages()).toEqual(['Two'])
  })
})
