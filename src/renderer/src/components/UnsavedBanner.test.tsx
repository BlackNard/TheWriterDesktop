import { WriterError } from '@shared/ipc'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '../i18n'
import en from '../i18n/en.json'
import { flushSave, queueSave, resetSaves } from '../state/autosave'
import { UnsavedBanner } from './UnsavedBanner'

afterEach(() => resetSaves())

describe('UnsavedBanner', () => {
  it('appears while a save is failing and goes once it works', async () => {
    const user = userEvent.setup()
    const save = vi
      .fn<(value: string) => Promise<void>>()
      .mockRejectedValueOnce(new WriterError('internal', 'disk'))
      .mockResolvedValue(undefined)
    render(
      <I18nextProvider i18n={i18n}>
        <UnsavedBanner />
      </I18nextProvider>
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => {
      queueSave('a', 'text', save)
      await flushSave('a').catch(() => undefined)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(en.saving.unsaved)
    await user.click(screen.getByRole('button', { name: en.saving.retryNow }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(save).toHaveBeenLastCalledWith('text')
  })
})
