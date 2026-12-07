import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useToasts } from '../../state/toasts'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { fakeApi, fakeProject } from '../../testApi'
import { currentPath, named, openWorkspace } from '../../workspace/testWorkspace'

const f = en.free
const b = en.book
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useToasts.getState().clear()
  applyLanguage('en')
})

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

async function chapter(title: string, text?: string) {
  const { id } = await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title })
  if (text) await api.manuscript.saveBody(id, doc(text))
  return id
}

const textBox = (name: string) => screen.findByRole('textbox', { name: named(en.editor.text, name) })

async function type(box: HTMLElement, text: string) {
  const { editor } = box as HTMLElement & { editor: Editor }
  await act(async () => {
    editor.commands.focus('end')
    editor.commands.insertContent(text)
  })
}

const stored = async (id: string) => JSON.stringify((await api.manuscript.get(id)).body)

describe('whole book view', () => {
  it('numbers every chapter', async () => {
    await chapter('First')
    await chapter('Second')
    openWorkspace(api, '/project/p1/manuscript/book')
    await textBox('Second')
    expect(
      screen.getAllByRole('article').map((article) => article.querySelector('.chapter-number')?.textContent)
    ).toEqual(['1', '2'])
  })

  it('is reached from the outline and shows every chapter in order on one page', async () => {
    await chapter('First', 'one two')
    await chapter('Second', 'three')
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(await screen.findByRole('link', { name: b.open }))
    expect(currentPath()).toBe('/project/p1/manuscript/book')
    expect(await textBox('First')).toHaveTextContent('one two')
    expect(await textBox('Second')).toHaveTextContent('three')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'First',
      'Second'
    ])
    expect(screen.getByText(en.manuscript.words.replace('{{number}}', '3'))).toBeInTheDocument()
  })

  it('saves edits into the chapter that was changed', async () => {
    const first = await chapter('First', 'one')
    const second = await chapter('Second', 'two')
    openWorkspace(api, '/project/p1/manuscript/book')
    await textBox('First')
    await type(await textBox('Second'), ' more')
    await act(() => flushPendingEdits())
    expect(await stored(second)).toContain('two more')
    expect(await stored(first)).not.toContain('more')
  })

  it('offers formatting for the chapter in use and keeps focus mode', async () => {
    await chapter('First', 'one')
    const user = openWorkspace(api, '/project/p1/manuscript/book')
    await type(await textBox('First'), '!')
    expect(screen.getByRole('toolbar', { name: en.editor.formatting })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.editor.focusMode }))
    expect(screen.queryByRole('toolbar', { name: en.editor.formatting })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.frame.menu })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('toolbar', { name: en.editor.formatting })).toBeInTheDocument()
  })

  it('opens a single chapter from its heading', async () => {
    const id = await chapter('First', 'one')
    const user = openWorkspace(api, '/project/p1/manuscript/book')
    await textBox('First')
    await user.click(screen.getByRole('link', { name: 'First' }))
    expect(currentPath()).toBe(`/project/p1/manuscript/${id}`)
  })

  it('invites a first chapter when there is none', async () => {
    openWorkspace(api, '/project/p1/manuscript/book')
    expect(await screen.findByText(en.manuscript.empty)).toBeInTheDocument()
  })

  it('leaves a chapter it cannot read untouched', async () => {
    const id = await chapter('Odd')
    await api.manuscript.saveBody(id, { type: 'doc', content: [{ type: 'mystery' }] })
    api.manuscript.saveBody.mockClear()
    openWorkspace(api, '/project/p1/manuscript/book')
    expect(await screen.findByRole('alert')).toHaveTextContent(en.editor.unreadable)
    await act(() => flushPendingEdits())
    expect(api.manuscript.saveBody).not.toHaveBeenCalled()
  })
})

describe('free writing page', () => {
  async function open() {
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(await screen.findByRole('link', { name: f.open }))
    expect(currentPath()).toBe('/project/p1/manuscript/free')
    return { user, box: await textBox(f.title) }
  }

  it('keeps loose writing out of the chapter list', async () => {
    const { user, box } = await open()
    await type(box, 'a stray thought')
    await user.click(screen.getByRole('link', { name: en.editor.back }))
    expect(await screen.findByText(en.manuscript.empty)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: f.open }))
    expect(await textBox(f.title)).toHaveTextContent('a stray thought')
  })

  it('turns the page into the next chapter and starts empty again', async () => {
    await chapter('Chapter 1')
    const { user, box } = await open()
    await type(box, 'the harbour at night')
    await user.click(screen.getByRole('button', { name: f.makeChapter }))
    expect(await textBox('Chapter 2')).toHaveTextContent('the harbour at night')
    expect(currentPath()).toMatch(/^\/project\/p1\/manuscript\/item-/)
    expect((await api.manuscript.freePage('p1')).body).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }]
    })
    expect(useToasts.getState().toasts.map((toast) => toast.message)).toEqual([
      named(f.moved, 'Chapter 2')
    ])
  })

  it('says why an empty page cannot become a chapter', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: f.makeChapter }))
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((toast) => toast.message)).toEqual([f.empty])
    )
    expect(await api.manuscript.list('p1')).toEqual([])
  })

  it('does not move text that could not be saved first', async () => {
    const { user, box } = await open()
    api.manuscript.saveBody.mockRejectedValue(new Error('disk'))
    await type(box, 'precious')
    await user.click(screen.getByRole('button', { name: f.makeChapter }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(f.failed)
    expect(api.manuscript.makeChapter).not.toHaveBeenCalled()
    expect(within(box).getByText('precious')).toBeInTheDocument()
  })

  it('does not take typing while the page is being moved', async () => {
    const { user, box } = await open()
    await type(box, 'moving')
    api.manuscript.makeChapter.mockReturnValue(new Promise(() => undefined))
    await user.click(screen.getByRole('button', { name: f.makeChapter }))
    await waitFor(() => expect(box).toHaveAttribute('contenteditable', 'false'))
  })

  it('changes writing direction on the page', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: en.editor.rightToLeft }))
    await waitFor(() =>
      expect(document.querySelector('.writing-page')).toHaveAttribute('dir', 'rtl')
    )
  })
})
