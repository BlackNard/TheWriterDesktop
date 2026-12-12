import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setApi } from '../../api'
import { applyLanguage, i18n } from '../../i18n'
import en from '../../i18n/en.json'
import { fakeApi } from '../../testApi'
import { VaultImport } from './VaultImport'

const v = en.vault
let api: ReturnType<typeof fakeApi>
const done = vi.fn()

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  applyLanguage('en')
  api.vault.scan.mockResolvedValue({
    name: 'My vault',
    skipped: 0,
    notes: [
      { key: 'Mara.md', folder: '', title: 'Mara', preview: 'a' },
      { key: 'x/Pier.md', folder: 'x', title: 'Pier', preview: 'b' }
    ]
  })
  api.vault.apply.mockResolvedValue({ added: 2, updated: 0, kept: 0, unchanged: 0 })
})

describe('importing a vault', () => {
  it('asks once and then says what was imported', async () => {
    const user = userEvent.setup()
    render(
      <I18nextProvider i18n={i18n}>
        <VaultImport projectId="p1" onDone={done} />
      </I18nextProvider>
    )
    await user.click(screen.getByRole('button', { name: v.open }))
    expect(api.vault.apply).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: v.run.replace('{{number}}', '2') }))
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(api.vault.apply).toHaveBeenCalledWith('p1')
    expect(screen.getByRole('status')).toHaveTextContent('2')
  })
})
