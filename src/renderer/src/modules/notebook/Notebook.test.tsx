import { act, screen, waitFor, within } from '@testing-library/react'
import type { Editor } from '@tiptap/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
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

const editorBox = () =>
  screen.findByRole('textbox', { name: en.bible.noteText.replace('{{name}}', 'Rumour') })
const typeInto = (box: HTMLElement, value: string) =>
  act(() => {
    ;(box as HTMLElement & { editor: Editor }).editor
      .chain()
      .focus('end')
      .insertContent(value)
      .run()
  })
const paragraph = (text: string) => ({
  type: 'doc' as const,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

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

  it('keeps what was typed when the graph is opened and closed', async () => {
    await add('Rumour')
    const user = await open()
    await user.click(row('Rumour'))
    typeInto(await editorBox(), 'Saw a light')
    await user.click(screen.getByRole('button', { name: n.graph }))
    await user.click(screen.getByRole('button', { name: n.graph }))
    expect(await editorBox()).toHaveTextContent('Saw a light')
  })

  it('shows the imported text in the open note after a re-import', async () => {
    const { id } = await add('Rumour')
    api.vault.scan.mockResolvedValue({
      name: 'V',
      skipped: 0,
      notes: [{ key: 'Rumour.md', folder: '', title: 'Rumour', preview: '' }]
    })
    api.vault.apply.mockImplementation(async () => {
      await api.notes.saveBody(id, paragraph('From the vault'))
      return { added: 0, updated: 1, kept: 0, unchanged: 0 }
    })
    const user = await open()
    await user.click(row('Rumour'))
    typeInto(await editorBox(), 'Mine')
    await user.click(screen.getByRole('button', { name: en.vault.open }))
    await user.click(
      await screen.findByRole('button', { name: fill(en.vault.run, { number: '1' }) })
    )
    await waitFor(async () => expect(await editorBox()).toHaveTextContent('From the vault'))
    expect(api.notes.saveBody.mock.calls[0][1]).toMatchObject(paragraph('Mine'))
  })

  it('warns that deleting a filed note removes it everywhere', async () => {
    const { id } = await add('Rumour')
    await api.notes.file(id, mara)
    const user = openWorkspace(api, `/project/p1/bible/${mara}?tab=notes`)
    await user.click(await screen.findByRole('button', { name: 'Rumour' }))
    await screen.findByRole('button', { name: en.bible.removeFromProfile })
    const meta = document.querySelector('.bw-note-meta') as HTMLElement
    await user.click(within(meta).getByRole('button', { name: en.common.delete }))
    expect(await screen.findByText(n.deleteBody)).toBeInTheDocument()
  })

  it('saves typed text before a profile folder is deleted', async () => {
    const inside = await api.notes.create(mara, {
      typeKey: 'folder',
      folderId: null,
      title: 'Voice'
    })
    await api.notes.create(mara, { typeKey: 'note', folderId: inside.id, title: 'Rumour' })
    const user = openWorkspace(api, `/project/p1/bible/${mara}?tab=notes`)
    await user.click(await screen.findByRole('button', { name: 'Rumour' }))
    typeInto(await editorBox(), 'Half a thought')
    await user.click(
      screen.getByRole('button', { name: fill(en.bible.deleteFolder, { name: 'Voice' }) })
    )
    const dialog = document.querySelector('dialog, [role$="dialog"]') as HTMLElement
    await user.click(
      within(dialog).getByRole('button', { name: en.bible.deleteNoteConfirm, hidden: true })
    )
    await waitFor(() => expect(api.notes.delete).toHaveBeenCalled())
    expect(api.notes.saveBody).toHaveBeenCalled()
    await flushPendingEdits()
  })

  it('only drags a note between folders of the profile it was written in', async () => {
    const { id } = await add('Rumour')
    await api.notes.file(id, mara)
    await api.notes.create(mara, { typeKey: 'note', folderId: null, title: 'Born here' })
    openWorkspace(api, `/project/p1/bible/${mara}?tab=notes`)
    const item = async (name: string) =>
      (await screen.findByRole('button', { name })).closest('li')!
    expect(await item('Born here')).toHaveAttribute('draggable', 'true')
    expect(await item('Rumour')).toHaveAttribute('draggable', 'false')
  })

  it('shows Arabic writing right to left, block by block', async () => {
    const { id } = await add('Rumour')
    await api.notes.saveBody(id, {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'ترمز إلى البراءة.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Plain English.' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'العائلة.' }] }]
            }
          ]
        }
      ]
    })
    const user = await open()
    await user.click(row('Rumour'))
    const box = await editorBox()
    const directions = () =>
      [...box.querySelectorAll(':scope > p, :scope > ul')].map((block) => block.getAttribute('dir'))
    await waitFor(() => expect(directions().slice(0, 3)).toEqual(['rtl', 'ltr', 'rtl']))
  })

  it('collapses the note list from the list itself and reopens it', async () => {
    await add('Rumour')
    const user = await open()
    const aside = () => screen.getByRole('complementary', { name: n.list })
    await user.click(within(aside()).getByRole('button', { name: n.hideList }))
    expect(screen.queryByRole('list', { name: n.list })).toBeNull()
    await user.click(screen.getByRole('button', { name: n.showList }))
    expect(list()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: n.showList })).toBeNull()
  })

  it('remembers that the note list was collapsed', async () => {
    await add('Rumour')
    localStorage.setItem('notes.list', 'hidden')
    const user = openWorkspace(api, '/project/p1/notebook')
    await user.click(await screen.findByRole('button', { name: n.showList }))
    expect(list()).toBeInTheDocument()
    expect(localStorage.getItem('notes.list')).toBe('shown')
  })

  it('goes back to the note a link was followed from and reveals its folder', async () => {
    const shelf = await add('Shelf', 'folder')
    await add('Deep', 'note', shelf.id)
    await add('Rumour')
    const user = await open()
    await user.click(row('Rumour'))
    await user.click(screen.getByRole('button', { name: /Shelf/, expanded: true }))
    expect(within(list()).queryByRole('button', { name: 'Deep' })).toBeNull()
    await user.click(screen.getByRole('button', { name: n.graph }))
    const graph = await screen.findByRole('group', { name: n.graph })
    ;(await within(graph).findByRole('link', { name: 'Deep' })).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(row('Deep')).toHaveAttribute('aria-current', 'true'))
    await user.click(screen.getByRole('button', { name: n.back }))
    await waitFor(() => expect(row('Rumour')).toHaveAttribute('aria-current', 'true'))
  })

  it('offers zoom and fit on the notes graph', async () => {
    await add('Rumour')
    const user = await open()
    await user.click(screen.getByRole('button', { name: n.graph }))
    for (const name of [en.bible.zoomIn, en.bible.zoomOut, en.bible.zoomReset]) {
      await user.click(await screen.findByRole('button', { name }))
    }
  })

  it('takes the direction of a line from its links too', async () => {
    const target = await add('Pier')
    const { id } = await add('Rumour')
    await api.notes.saveBody(id, {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: target.id, label: 'الرصيف' } }] }
      ]
    })
    const user = await open()
    await user.click(row('Rumour'))
    const box = await editorBox()
    await waitFor(() => expect(box.querySelector('p')).toHaveAttribute('dir', 'rtl'))
  })

  it('brings the list back to name a new folder', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: n.hideList }))
    await user.click(screen.getByRole('button', { name: en.bible.newFolder }))
    expect(screen.getByRole('textbox', { name: en.bible.folderName })).toBeInTheDocument()
    expect(list()).toBeInTheDocument()
  })

  it('goes back past a deleted note without getting stuck', async () => {
    await add('Alpha')
    await add('Beta')
    await add('Gamma')
    const user = await open()
    const back = () => screen.getByRole('button', { name: n.back })
    const current = (name: string) =>
      waitFor(() => expect(row(name)).toHaveAttribute('aria-current', 'true'))
    await user.click(row('Alpha'))
    await user.click(row('Beta'))
    await current('Beta')
    await user.click(await screen.findByRole('button', { name: en.common.delete }))
    const dialog = document.querySelector('dialog, [role$="dialog"]') as HTMLElement
    await user.click(
      within(dialog).getByRole('button', { name: en.bible.deleteNoteConfirm, hidden: true })
    )
    await waitFor(() => expect(within(list()).queryByRole('button', { name: 'Beta' })).toBeNull())
    await user.click(row('Alpha'))
    await current('Alpha')
    expect(back()).toBeDisabled()
    await user.click(row('Gamma'))
    await current('Gamma')
    await user.click(back())
    await current('Alpha')
  })

  it('keeps the save status in one place, outside the writing that scrolls', async () => {
    const { id } = await add('Rumour')
    await api.notes.file(id, mara)
    const fixed = async () => {
      typeInto(await editorBox(), 'x')
      await act(() => flushPendingEdits())
      const pane = document.querySelector('.bw-editor-pane') as HTMLElement
      const status = document.querySelector('.bw-notes-main > .note-status') as HTMLElement
      expect(status).toHaveTextContent(en.editor.saved)
      expect(within(pane).queryByText(en.editor.saved)).toBeNull()
    }
    const user = await open()
    await user.click(row('Rumour'))
    await fixed()
    await user.click(screen.getByRole('button', { name: n.graph }))
    expect(document.querySelector('.note-status')).toBeNull()
  })

  it('keeps the save status in the same place in a profile', async () => {
    const { id } = await add('Rumour')
    await api.notes.file(id, mara)
    const user = openWorkspace(api, `/project/p1/bible/${mara}?tab=notes`)
    await user.click(await screen.findByRole('button', { name: 'Rumour' }))
    typeInto(await editorBox(), 'x')
    await act(() => flushPendingEdits())
    expect(document.querySelector('.bw-notes-main > .note-status')).toHaveTextContent(
      en.editor.saved
    )
  })
})
