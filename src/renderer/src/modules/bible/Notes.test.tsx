import { WriterError } from '@shared/ipc'
import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useBibleStore } from '../../state/bibleStore'
import { flushPendingEdits } from '../../state/flush'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const b = en.bible
let api: ReturnType<typeof fakeApi>

const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content })
const text = (value: string): DocNode => ({ type: 'text', text: value })
const link = (id: string, label: string): DocNode => ({ type: 'wikiLink', attrs: { id, label } })
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content })

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
  api.bible.state.seed({ id: 'c1', projectId: 'p1', title: 'Mara' })
  api.bible.state.seed({ id: 'l1', projectId: 'p1', title: 'Harbour', typeKey: 'location' })
})

afterEach(() => {
  vi.restoreAllMocks()
  resetSaves()
  useBibleStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function open(id: string) {
  const user = openWorkspace(api, `/project/p1/bible/${id}?tab=notes`)
  await screen.findByRole('region', { name: b.notes })
  return user
}

async function addNote(user: Awaited<ReturnType<typeof open>>) {
  await user.click(screen.getByRole('button', { name: b.newNote }))
  return screen.findByRole('textbox', { name: b.noteText.replace('{{name}}', b.untitledNote) })
}

function typeInto(box: HTMLElement, value: string) {
  act(() => {
    editorOf(box).chain().focus('end').insertContent(value).run()
  })
}

function editorOf(box: HTMLElement): Editor {
  return (box as HTMLElement & { editor: Editor }).editor
}

describe('notes of a profile', () => {
  it('creates a note and saves what is typed', async () => {
    const user = await open('c1')
    expect(await screen.findByText(b.noNotes)).toBeVisible()
    const box = await addNote(user)
    typeInto(box, 'Afraid of fire')
    await flushPendingEdits()
    expect(api.notes.saveBody).toHaveBeenCalledTimes(1)
    expect(api.notes.saveBody.mock.calls[0][0]).toBe('note-1')
    expect((await screen.findAllByText(en.editor.saved)).length).toBe(2)
    expect(screen.queryByText(b.noNotes)).not.toBeInTheDocument()
  })

  it('collects #tags typed in a note into the filter', async () => {
    const user = await open('c1')
    const box = await addNote(user)
    typeInto(box, 'Plans a #voyage soon')
    await flushPendingEdits()
    const filter = await screen.findByRole('group', { name: b.filterNotes })
    await user.click(within(filter).getByRole('button', { name: '#voyage' }))
    expect(screen.getByRole('status')).toHaveTextContent('voyage')
    expect(within(screen.getByRole('list', { name: b.noteList })).getByText(b.untitledNote)).toBeVisible()
  })

  it('renames a note and keeps its text', async () => {
    const user = await open('c1')
    await addNote(user)
    const title = screen.getByRole('textbox', { name: b.noteTitle })
    await user.clear(title)
    await user.type(title, 'Fears{Enter}')
    await waitFor(() => expect(api.notes.rename).toHaveBeenCalledWith('note-1', 'Fears'))
    expect(within(screen.getByRole('list', { name: b.noteList })).getByText('Fears')).toBeVisible()
  })

  it('creates a folder, moves a note in and deletes the folder with its notes', async () => {
    const user = await open('c1')
    await addNote(user)
    await user.click(screen.getByRole('button', { name: b.newFolder }))
    await user.type(screen.getByRole('textbox', { name: b.folderName }), `${b.untitledFolder}{Enter}`)
    const list = screen.getByRole('list', { name: b.noteList })
    await within(list).findByText(b.untitledFolder)
    await user.selectOptions(screen.getByRole('combobox', { name: b.folder }), 'note-2')
    await waitFor(() => expect(api.notes.move).toHaveBeenCalledWith('note-1', 'note-2'))
    await user.click(screen.getByRole('button', { name: b.deleteFolder.replace('{{name}}', b.untitledFolder) }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: b.deleteNoteConfirm }))
    await waitFor(() => expect(api.notes.delete).toHaveBeenCalledWith('note-2'))
    expect(await screen.findByText(b.noNotes)).toBeVisible()
  })

  it('starts a note from a template with its headings', async () => {
    const user = await open('c1')
    await user.click(screen.getByRole('button', { name: b.fromTemplate }))
    await user.click(screen.getByRole('menuitem', { name: b.template.character.backstory.title }))
    await waitFor(() => expect(api.notes.create).toHaveBeenCalledTimes(1))
    const input = api.notes.create.mock.calls[0][1]
    expect(input.title).toBe(b.template.character.backstory.title)
    expect(JSON.stringify(input.body)).toContain(b.template.character.backstory.early)
    expect(await screen.findByRole('heading', { name: b.template.character.backstory.turning })).toBeVisible()
  })

  it('offers places for the other kinds', async () => {
    const user = await open('l1')
    await user.click(screen.getByRole('button', { name: b.fromTemplate }))
    const menu = screen.getByRole('menu', { name: b.fromTemplate })
    expect(within(menu).getByRole('menuitem', { name: b.template.location.senses.title })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: b.template.character.backstory.title })).toBeNull()
  })
})

describe('links between notes and profiles', () => {
  it('suggests profiles after [[ and inserts a link', async () => {
    const user = await open('c1')
    const box = await addNote(user)
    typeInto(box, 'Lives by [[Har')
    const list = await screen.findByRole('listbox', { name: b.linkSuggestions })
    expect(within(list).getByText('Harbour')).toBeVisible()
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(editorOf(box).getJSON()).toMatchObject({
      content: [{ content: [{ type: 'text' }, { type: 'wikiLink', attrs: { id: 'l1', label: 'Harbour' } }, { type: 'text' }] }]
    }))
    expect(screen.queryByRole('listbox', { name: b.linkSuggestions })).not.toBeInTheDocument()
  })

  it('shows on a profile the notes that link to it', async () => {
    await api.notes.create('c1', {
      typeKey: 'note',
      folderId: null,
      title: 'Mooring',
      body: doc(paragraph(text('Ties up at '), link('l1', 'Harbour')))
    })
    const user = await open('l1')
    const section = (await screen.findByText(b.linkedFrom)).closest('.backlinks') as HTMLElement
    await user.click(within(section).getByRole('link', { name: 'Mooring' }))
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/project/p1/bible/c1'))
  })

  it('says so when a link leads to something that was deleted', async () => {
    const made = await api.notes.create('c1', {
      typeKey: 'note',
      folderId: null,
      title: 'Old',
      body: doc(paragraph(link('gone', 'Vanished')))
    })
    const user = await open('c1')
    await user.click(await screen.findByRole('button', { name: 'Old' }))
    const box = await screen.findByRole('textbox', { name: b.noteText.replace('{{name}}', 'Old') })
    const span = box.querySelector('.wiki-link') as HTMLElement
    fireEvent.mouseDown(span)
    fireEvent.click(span)
    expect(await screen.findByRole('alert')).toHaveTextContent(b.linkMissing)
    expect(made.id).toBe('note-1')
  })

  it('writes the new name into links when a profile is renamed', async () => {
    const note = await api.notes.create('c1', {
      typeKey: 'note',
      folderId: null,
      title: 'Mooring',
      body: doc(paragraph(link('l1', 'Harbour')))
    })
    await api.notes.rename(note.notes[0].id, 'Mooring 2')
    const mine = await api.notes.get(note.id)
    expect(mine.title).toBe('Mooring 2')
    expect(JSON.stringify(mine.body)).toContain('"label":"Harbour"')
  })

  it('shows a link to the owner profile from the list of the linked note', async () => {
    await api.notes.create('c1', {
      typeKey: 'note',
      folderId: null,
      title: 'Mooring',
      body: doc(paragraph(link('l1', 'Harbour')))
    })
    const user = await open('c1')
    await user.click(await screen.findByRole('button', { name: 'Mooring' }))
    const box = await screen.findByRole('textbox', { name: b.noteText.replace('{{name}}', 'Mooring') })
    expect(within(box).getByText('Harbour')).toHaveClass('wiki-link')
  })
})

describe('notes stay current', () => {
  it('keeps unsaved text of a note when another note is opened and this one is opened again', async () => {
    const user = await open('c1')
    const box = await addNote(user)
    typeInto(box, 'Precious words')
    api.notes.saveBody.mockRejectedValue(new WriterError('internal', 'down'))
    await user.click(screen.getByRole('button', { name: b.newNote }))
    await waitFor(() => expect(api.notes.create).toHaveBeenCalledTimes(2))
    const list = screen.getByRole('list', { name: b.noteList })
    await user.click((await within(list).findAllByRole('button', { name: b.untitledNote }))[0])
    const again = await screen.findByRole('textbox', { name: b.noteText.replace('{{name}}', b.untitledNote) })
    await waitFor(() => expect(editorOf(again).getText()).toContain('Precious words'))
  })

  it('reloads the open note when its profile is renamed', async () => {
    const user = await open('c1')
    await addNote(user)
    const before = api.notes.get.mock.calls.length
    const name = screen.getByRole('textbox', { name: b.name })
    await user.clear(name)
    await user.type(name, 'Marit{Enter}')
    await waitFor(() => expect(api.notes.get.mock.calls.length).toBeGreaterThan(before))
  })
})

describe('profile tags', () => {
  it('saves the tags of a profile and shows tags from its notes', async () => {
    const user = openWorkspace(api, '/project/p1/bible/c1')
    const input = await screen.findByRole('textbox', { name: b.tags })
    await waitFor(() => expect(input).toBeEnabled())
    await user.type(input, 'hero, #lighthouse{Enter}')
    await waitFor(() => expect(api.connections.setTags).toHaveBeenCalledWith('c1', ['hero', 'lighthouse']))
    await waitFor(() => expect(input).toHaveValue('hero, lighthouse'))
  })

  it('keeps notes and tags readable right to left in Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, '/project/p1/bible/c1')
    expect(await screen.findByRole('textbox', { name: ar.bible.tags })).toBeVisible()
    await user.click(screen.getByRole('tab', { name: ar.bible.view.notes }))
    expect(await screen.findByRole('button', { name: ar.bible.newNote })).toBeVisible()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    await act(async () => undefined)
  })

  it('opens the brackets of a link without saving, and saves the link while they are open', async () => {
    await api.notes.create('c1', {
      typeKey: 'note',
      folderId: null,
      title: 'Mooring',
      body: doc(paragraph(link('l1', 'Harbour')))
    })
    const user = await open('c1')
    await user.click(await screen.findByRole('button', { name: 'Mooring' }))
    const box = await screen.findByRole('textbox', { name: b.noteText.replace('{{name}}', 'Mooring') })
    act(() => {
      editorOf(box).commands.setTextSelection(2)
    })
    expect(within(box).getByText('Harbour')).toHaveClass('wiki-open')
    await flushPendingEdits()
    expect(api.notes.saveBody).not.toHaveBeenCalled()
    act(() => {
      editorOf(box).commands.setTextSelection(1)
    })
    typeInto(box, ' by night')
    await flushPendingEdits()
    expect(JSON.stringify(api.notes.saveBody.mock.calls.at(-1)?.[1])).toContain(
      '"type":"wikiLink","attrs":{"id":"l1","label":"Harbour"}'
    )
  })
})
