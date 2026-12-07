import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSave, resetSaves } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSavedField } from './useSavedField'

const original = useManuscriptStore.getState().update

afterEach(() => {
  resetSaves()
  useManuscriptStore.setState({ update: original })
})

describe('useSavedField', () => {
  it('drops a draft once a failed save has gone through, so later changes show', async () => {
    const update = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined)
    useManuscriptStore.setState({ update })
    const field = renderHook(({ stored }) => useSavedField('a', 'synopsis', stored), {
      initialProps: { stored: 'Old' }
    })
    act(() => field.result.current.onFocus())
    act(() => field.result.current.onChange({ target: { value: 'Mine' } }))
    await act(async () => field.result.current.onBlur())
    expect(field.result.current.value).toBe('Mine')

    await act(async () => flushSave('field:a:synopsis'))
    field.rerender({ stored: 'Changed in Details' })

    expect(field.result.current.value).toBe('Changed in Details')
  })
})
