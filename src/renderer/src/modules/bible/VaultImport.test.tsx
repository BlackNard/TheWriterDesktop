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
const fill = (text: string, name: string) => text.replace('{{name}}', name)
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
      { key: 'Mara.md', folder: '', title: 'Mara', preview: 'a', length: 6, suggestion: 'character' },
      { key: 'Pier.md', folder: 'x', title: 'Pier', preview: 'b', length: 6, suggestion: 'idea' }
    ]
  })
})

describe('importing a vault', () => {
  it('lets each note be placed before anything is imported', async () => {
    const user = userEvent.setup()
    render(
      <I18nextProvider i18n={i18n}>
        <VaultImport projectId="p1" entries={[]} onDone={done} />
      </I18nextProvider>
    )
    await user.click(screen.getByRole('button', { name: v.open }))
    const place = await screen.findByRole('combobox', { name: fill(v.placeFor, 'Pier') })
    await user.selectOptions(place, 'note')
    const run = screen.getByRole('button', { name: v.run.replace('{{number}}', '2') })
    expect(run).toBeDisabled()
    await user.selectOptions(
      screen.getByRole('combobox', { name: fill(v.profileFor, 'Pier') }),
      'k:Mara.md'
    )
    await user.click(run)
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(api.vault.apply).toHaveBeenCalledWith('p1', [
      { key: 'Mara.md', kind: 'character' },
      { key: 'Pier.md', kind: 'note', owner: { key: 'Mara.md' } }
    ])
  })
})
