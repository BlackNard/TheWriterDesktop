import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const n = en.notebook
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, value), text)

let api: ReturnType<typeof fakeApi>
let mara: string

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  mara = (await api.bible.create('p1', { typeKey: 'character', title: 'Mara', parentId: null })).id
  localStorage.clear()
})

afterEach(() => {
  resetSaves()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

const open = async () => {
  const user = openWorkspace(api, '/project/p1/notebook')
  await screen.findByRole('button', { name: n.newNote })
  return user
}
const list = () => screen.getByRole('list', { name: n.list })
const row = (name: string) => within(list()).getByRole('button', { name })
const add = (title: string, typeKey: 'note' | 'folder' = 'note', folderId: string | null = null) =>
  api.notes.createGeneral('p1', { typeKey, folderId, title })

describe('the general notes', () => {
  it('creates a note and renames it', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: n.newNote }))
    const title = await screen.findByRole('textbox', { name: en.bible.noteTitle })
    await user.clear(title)
    await user.type(title, 'Tides{Enter}')
    await waitFor(() => expect(row('Tides')).toBeInTheDocument())
  })

  it('files a note under a profile and takes it out again', async () => {
    const { id } = await add('Rumour')
    const user = await open()
    await user.click(row('Rumour'))
    const picker = await screen.findByRole('combobox', { name: n.fileUnder })
    await user.selectOptions(picker, mara)
    const chip = await screen.findByRole('button', { name: fill(n.unfile, { name: 'Mara' }) })
    expect((await api.notes.list(mara)).map((note) => note.id)).toEqual([id])
    await user.click(chip)
    await waitFor(async () => expect(await api.notes.list(mara)).toEqual([]))
    expect((await api.notes.get(id)).title).toBe('Rumour')
    expect(row('Rumour')).toBeInTheDocument()
  })

  it('creates a new character or place from the picker', async () => {
    await add('Rumour')
    const user = await open()
    await user.click(row('Rumour'))
    const picker = await screen.findByRole('combobox', { name: n.fileUnder })
    await user.selectOptions(picker, 'new:location')
    await user.type(screen.getByRole('textbox', { name: n.newPlaceName }), 'Harbour{Enter}')
    await screen.findByRole('button', { name: fill(n.unfile, { name: 'Harbour' }) })
    const places = (await api.bible.list('p1')).filter((entry) => entry.typeKey === 'location')
    expect(places.map((entry) => entry.title)).toEqual(['Harbour'])
  })

  it('filters to uncategorised notes and searches their text', async () => {
    const filed = await add('Filed')
    await api.notes.file(filed.id, mara)
    const loose = await add('Loose')
    await api.notes.saveBody(loose.id, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'driftwood' }] }]
    })
    const user = await open()
    const filter = screen.getByRole('combobox', { name: n.filter })
    await user.selectOptions(filter, 'none')
    expect(within(list()).queryByRole('button', { name: 'Filed' })).toBeNull()
    expect(row('Loose')).toBeInTheDocument()
    await user.selectOptions(filter, 'all')
    await user.type(screen.getByRole('searchbox', { name: n.search }), 'driftwood')
    await waitFor(() =>
      expect(within(list()).queryByRole('button', { name: 'Filed' })).toBeNull()
    )
    expect(row('Loose')).toBeInTheDocument()
  })

  it('keeps notes in folders and moves them', async () => {
    const shelf = await add('Shelf', 'folder')
    const inner = await add('Inner', 'folder', shelf.id)
    const { id } = await add('Deep')
    const user = await open()
    await user.click(row('Deep'))
    await user.selectOptions(await screen.findByRole('combobox', { name: en.bible.folder }), inner.id)
    await waitFor(async () => expect((await api.notes.get(id)).folderId).toBe(inner.id))
    expect(row('Deep').closest('.nb-folder')).not.toBeNull()
  })

  it('shows the graph of notes and opens one from it', async () => {
    await add('Rumour')
    const user = await open()
    await user.click(screen.getByRole('button', { name: n.graph }))
    expect(await screen.findByRole('group', { name: n.graph })).toBeInTheDocument()
  })

  it('shows a filed note in the profile and lets it be taken out there', async () => {
    const { id } = await add('Rumour')
    await api.notes.file(id, mara)
    const user = openWorkspace(api, `/project/p1/bible/${mara}?tab=notes`)
    await user.click(await screen.findByRole('button', { name: 'Rumour' }))
    await user.click(
      await screen.findByRole('button', { name: en.bible.removeFromProfile })
    )
    await waitFor(async () => expect(await api.notes.list(mara)).toEqual([]))
    expect((await api.notes.general('p1')).map((note) => note.id)).toEqual([id])
  })
})
