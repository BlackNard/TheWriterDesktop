import { WriterError } from '@shared/ipc'
import type { ChapterMatches, DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import en from '../../i18n/en.json'
import { queueSave, resetSaves } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useOutlineStore } from '../../state/outlineStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { useWritingStore } from '../../state/writingStore'
import { fakeApi, fakeProject } from '../../testApi'
import { currentPath, held, HISTORY_BACK, named, openWorkspace } from '../../workspace/testWorkspace'

const s = en.search
let api: ReturnType<typeof fakeApi>
let first: string
let second: string
let scrolled: MockInstance<typeof window.scrollBy>

const doc = (...lines: string[]): DocNode => ({
  type: 'doc',
  content: lines.map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] }))
})

const add = async (title: string, body: DocNode) => {
  const { id } = await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title })
  await api.manuscript.saveBody(id, body)
  return id
}

beforeEach(async () => {
  scrolled = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
  api = fakeApi([fakeProject('p1', 'One')])
  first = await add('Arrival', doc('The harbour slept.', 'No harbour lights.'))
  second = await add('Harbour', doc('Dark water.'))
})

afterEach(() => {
  scrolled.mockRestore()
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  useOutlineStore.getState().reset()
})

async function open() {
  const user = openWorkspace(api, '/project/p1/manuscript')
  const toggle = await screen.findByRole('button', { name: s.title })
  await user.click(toggle)
  const panel = await screen.findByRole('complementary', { name: s.title })
  const box = within(panel).getByRole('searchbox', { name: s.input })
  return { user, panel, box, toggle }
}

const snippets = (panel: HTMLElement) =>
  within(panel)
    .queryAllByRole('link')
    .filter((link) => link.classList.contains('search-snippet'))

const selected = (editor: Editor) =>
  editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to)

async function editorFor(name: string): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(en.editor.text, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

describe('the search panel', () => {
  it('stays away until asked for, and closes again', async () => {
    const { user, toggle, box } = await open()
    expect(box).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await user.click(toggle)
    expect(screen.queryByRole('complementary', { name: s.title })).not.toBeInTheDocument()
  })

  it('searches after a pause in typing and marks each match', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'harbour')
    expect(api.manuscript.search).not.toHaveBeenCalled()
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    expect(api.manuscript.search.mock.calls).toEqual([['p1', 'harbour']])
    expect(snippets(panel).map((link) => link.textContent)).toEqual([
      'The harbour slept.',
      'No harbour lights.'
    ])
    expect(snippets(panel)[0].querySelector('mark')).toHaveTextContent('harbour')
    expect(snippets(panel)[0]).toHaveAttribute('dir', 'ltr')
    const title = within(panel).getByRole('link', { name: /^2\s*Harbour$/ })
    expect(title.querySelector('mark')).toHaveTextContent('Harbour')
  })

  it('says when nothing is found, and clears with the query', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'mountain')
    expect(await within(panel).findByText(s.none)).toBeVisible()
    await user.clear(box)
    expect(within(panel).queryByText(s.none)).not.toBeInTheDocument()
  })

  it('saves what is still pending before it looks', async () => {
    const { user, panel, box } = await open()
    const save = vi.fn(async () => undefined)
    queueSave('pending', 'words', save)
    await user.type(box, 'harbour')
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(
      api.manuscript.search.mock.invocationCallOrder[0]
    )
  })

  it('searches again when the chapters change their order', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'water')
    await waitFor(() => expect(snippets(panel)).toHaveLength(1))
    await act(() => useManuscriptStore.getState().move(second, { parentId: null, index: 0 }))
    await waitFor(() =>
      expect(within(panel).getByRole('link', { name: /^1\s*Harbour$/ })).toBeVisible()
    )
  })

  it('ignores an answer to an older query', async () => {
    const gate = held<ChapterMatches[]>()
    const real = api.manuscript.search.getMockImplementation()!
    api.manuscript.search.mockImplementationOnce(() => gate.promise)
    const { user, panel, box } = await open()
    await user.type(box, 'slept')
    await waitFor(() => expect(api.manuscript.search).toHaveBeenCalledTimes(1))
    const old = await real('p1', 'slept')
    await user.clear(box)
    await user.type(box, 'water')
    await waitFor(() => expect(snippets(panel)).toHaveLength(1))
    gate.release(old)
    await gate.promise
    expect(snippets(panel).map((link) => link.textContent)).toEqual(['Dark water.'])
  })

  it('offers to try again when the search fails', async () => {
    api.manuscript.search.mockRejectedValueOnce(new WriterError('internal', 'broken'))
    const { user, panel, box } = await open()
    await user.type(box, 'water')
    expect(await within(panel).findByRole('alert')).toHaveTextContent(s.failed)
    await user.click(within(panel).getByRole('button', { name: en.common.retry }))
    await waitFor(() => expect(snippets(panel)).toHaveLength(1))
  })

  it('opens the chapter at the chosen match', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'HARBOUR')
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    await user.click(snippets(panel)[1])
    const editor = await editorFor('Arrival')
    expect(currentPath()).toBe(`/project/p1/manuscript/${first}`)
    await waitFor(() => expect(editor.view.dom).toHaveFocus())
    expect(selected(editor)).toBe('harbour')
    expect(editor.state.selection.$from.parent.textContent).toBe('No harbour lights.')
    await waitFor(() => expect(scrolled).toHaveBeenCalled())
  })

  it('applies an opened match once, not again on the way back', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'harbour')
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    await user.click(snippets(panel)[1])
    const editor = await editorFor('Arrival')
    await waitFor(() => expect(selected(editor)).toBe('harbour'))
    await waitFor(() => expect(scrolled).toHaveBeenCalled())
    await user.click(screen.getByRole('link', { name: en.editor.next }))
    await editorFor('Harbour')
    await user.click(screen.getByRole('button', { name: HISTORY_BACK }))
    const again = await editorFor('Arrival')
    expect(currentPath()).toBe(`/project/p1/manuscript/${first}`)
    expect(again.state.selection.empty).toBe(true)
  })

  it('says when recent changes are not saved and may be missing', async () => {
    const { user, panel, box } = await open()
    queueSave('stuck', 'words', async () => {
      throw new WriterError('internal', 'disk full')
    })
    await user.type(box, 'water')
    await waitFor(() => expect(snippets(panel)).toHaveLength(1))
    expect(within(panel).getByRole('alert')).toHaveTextContent(s.behind)
    resetSaves()
    await user.clear(box)
    await user.type(box, 'harbour')
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('opens a chapter found only by its title', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'harb')
    await user.click(await within(panel).findByRole('link', { name: /^2\s*Harbour$/ }))
    const editor = await editorFor('Harbour')
    expect(currentPath()).toBe(`/project/p1/manuscript/${second}`)
    expect(editor.state.selection.empty).toBe(true)
  })

  it('shows the same search with fresh results on the way back', async () => {
    const { user, panel, box } = await open()
    await user.type(box, 'harbour')
    await waitFor(() => expect(snippets(panel)).toHaveLength(2))
    await user.click(snippets(panel)[1])
    await editorFor('Arrival')
    await api.manuscript.saveBody(first, doc('No harbour lights.', 'A harbour bell.'))
    api.manuscript.search.mockClear()
    await user.click(screen.getByRole('link', { name: en.editor.back }))
    const again = await screen.findByRole('complementary', { name: s.title })
    expect(within(again).getByRole('searchbox', { name: s.input })).toHaveValue('harbour')
    await waitFor(() =>
      expect(snippets(again).map((link) => link.textContent)).toEqual([
        'No harbour lights.',
        'A harbour bell.'
      ])
    )
    expect(api.manuscript.search.mock.calls).toEqual([['p1', 'harbour']])
  })

  it('keeps the open panel and the query of each novel apart', async () => {
    api = fakeApi([fakeProject('p1', 'One'), fakeProject('p2', 'Two')])
    const { user, box, toggle } = await open()
    await user.type(box, 'water')
    await user.click(toggle)
    cleanup()
    openWorkspace(api, '/project/p2/manuscript')
    const other = await screen.findByRole('button', { name: s.title })
    expect(other).toHaveAttribute('aria-pressed', 'false')
    await user.click(other)
    expect(screen.getByRole('searchbox', { name: s.input })).toHaveValue('')
    cleanup()
    openWorkspace(api, '/project/p1/manuscript')
    const mine = await screen.findByRole('button', { name: s.title })
    expect(mine).toHaveAttribute('aria-pressed', 'false')
    await user.click(mine)
    expect(screen.getByRole('searchbox', { name: s.input })).toHaveValue('water')
  })

  it('gives way to the details of a chapter and back', async () => {
    const { user, toggle } = await open()
    await user.click(screen.getByRole('button', { name: named(en.manuscript.select, 'Arrival') }))
    expect(screen.queryByRole('complementary', { name: s.title })).not.toBeInTheDocument()
    await user.click(toggle)
    expect(screen.getAllByRole('complementary')).toHaveLength(1)
  })
})
