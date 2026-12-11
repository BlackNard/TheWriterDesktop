import { WriterError } from '@shared/ipc'
import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { currentPath, named, openWorkspace } from '../../workspace/testWorkspace'

const e = en.editor
let api: ReturnType<typeof fakeApi>
let first: string
let second: string

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  const add = async (title: string) =>
    (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title })).id
  first = await add('First')
  second = await add('Second')
  await api.manuscript.saveBody(first, doc('Once upon a time'))
  api.manuscript.saveBody.mockClear()
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
})

async function editorFor(title: string): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(e.text, title) })
  return (box as HTMLElement & { editor: Editor }).editor
}

async function open(id = first, title = 'First') {
  const user = openWorkspace(api, `/project/p1/manuscript/${id}`)
  const editor = await editorFor(title)
  return { user, editor }
}

const type = (editor: Editor, text: string) =>
  act(() => {
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, text)
  })

const savedText = async (id: string) =>
  JSON.stringify((await api.manuscript.get(id)).body)

describe('opening a chapter', () => {
  it('shows its text, title and live word count', async () => {
    const { editor } = await open()
    expect(editor.getText()).toBe('Once upon a time')
    expect(screen.getByRole('textbox', { name: en.manuscript.title })).toHaveValue('First')
    expect(screen.getByText(en.manuscript.words.replace('{{number}}', '4'))).toBeVisible()
    await type(editor, ' there was rain')
    expect(screen.getByText(en.manuscript.words.replace('{{number}}', '7'))).toBeVisible()
  })

  it('shows where the chapter stands in the book', async () => {
    const { user } = await open(second, 'Second')
    const title = () => screen.getByRole('textbox', { name: en.manuscript.title })
    expect(title()).toHaveAccessibleDescription('2')
    await user.click(screen.getByRole('link', { name: e.previous }))
    await editorFor('First')
    expect(title()).toHaveAccessibleDescription('1')
  })

  it('is reached from the outline and leads back to it', async () => {
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(
      await screen.findByRole('link', { name: en.manuscript.write.replace('{{name}}', 'First') })
    )
    expect(currentPath()).toBe(`/project/p1/manuscript/${first}`)
    await editorFor('First')
    await user.click(screen.getByRole('link', { name: e.back }))
    expect(currentPath()).toBe('/project/p1/manuscript')
  })

  it('returns to the outline for something that cannot be written in', async () => {
    openWorkspace(api, '/project/p1/manuscript/missing')
    await waitFor(() => expect(currentPath()).toBe('/project/p1/manuscript'))
  })

  it('does not open text it cannot understand, so nothing is overwritten', async () => {
    await api.manuscript.saveBody(first, { type: 'doc', content: [{ type: 'mystery' }] })
    api.manuscript.saveBody.mockClear()
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    expect(await screen.findByRole('alert')).toHaveTextContent(e.unreadable)
    expect(screen.queryByRole('textbox', { name: named(e.text, 'First') })).not.toBeInTheDocument()
    await act(() => flushPendingEdits())
    expect(api.manuscript.saveBody).not.toHaveBeenCalled()
  })

  it.each<[string, DocNode]>([
    ['a paragraph setting', { type: 'doc', content: [{ type: 'paragraph', attrs: { indent: 2 } }] }],
    [
      'a formatting setting',
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'x', marks: [{ type: 'bold', attrs: { shade: 1 } }] }]
          }
        ]
      }
    ]
  ])('does not open text carrying %s it would drop', async (_name, body) => {
    await api.manuscript.saveBody(first, body)
    openWorkspace(api, `/project/p1/manuscript/${first}`)
    expect(await screen.findByRole('alert')).toHaveTextContent(e.unreadable)
  })

  it('opens an empty document', async () => {
    await api.manuscript.saveBody(first, { type: 'doc' })
    const { editor } = await open()
    expect(editor.getText()).toBe('')
  })

  it('refuses to add more than can be saved, and says so', async () => {
    const { editor } = await open()
    act(() => {
      editor.commands.insertContent('a'.repeat(10_000_001))
    })
    expect(editor.getText()).toBe('Once upon a time')
    expect(screen.getByRole('alert')).toHaveTextContent(e.tooLarge)
    await type(editor, ' still')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(editor.getText()).toBe('Once upon a time still')
  })

  it('says when the text cannot be loaded and tries again', async () => {
    api.manuscript.get.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    expect(await screen.findByRole('alert')).toHaveTextContent(e.loadFailed)
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect((await editorFor('First')).getText()).toBe('Once upon a time')
  })
})

describe('never losing text', () => {
  it('saves after a pause and says so', async () => {
    const { editor } = await open()
    expect(screen.getByText(e.saved)).toBeVisible()
    await type(editor, ' again')
    expect(screen.getByText(e.saving)).toBeVisible()
    await waitFor(() => expect(screen.getByText(e.saved)).toBeVisible(), { timeout: 3000 })
    expect(await savedText(first)).toContain('Once upon a time again')
  })

  it('saves at once with Ctrl+S', async () => {
    const { user, editor } = await open()
    await type(editor, ' now')
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(api.manuscript.saveBody).toHaveBeenCalledTimes(1))
  })

  it('saves when the window closes', async () => {
    const { editor } = await open()
    await type(editor, ' closing')
    await act(() => flushPendingEdits())
    expect(await savedText(first)).toContain('closing')
  })

  it('saves when moving to the next chapter and back', async () => {
    const { user, editor } = await open()
    await type(editor, ' moving')
    await user.click(screen.getByRole('link', { name: e.next }))
    expect(currentPath()).toBe(`/project/p1/manuscript/${second}`)
    await editorFor('Second')
    await waitFor(async () => expect(await savedText(first)).toContain('moving'))
    await user.click(screen.getByRole('link', { name: e.previous }))
    expect((await editorFor('First')).getText()).toBe('Once upon a time moving')
  })

  it('saves when leaving for the library', async () => {
    const { user, editor } = await open()
    await type(editor, ' leaving')
    await user.click(screen.getByRole('link', { name: en.library.title }))
    await waitFor(async () => expect(await savedText(first)).toContain('leaving'))
  })

  it('shows a failed save, keeps the text when reopened and saves it later', async () => {
    api.manuscript.saveBody.mockRejectedValue(new WriterError('internal', 'disk'))
    const { user, editor } = await open()
    await type(editor, ' unsaved')
    await user.keyboard('{Control>}s{/Control}')
    expect(await screen.findByText(e.notSaved)).toBeVisible()
    await expect(act(() => flushPendingEdits())).rejects.toThrow('disk')
    await user.click(screen.getByRole('link', { name: e.next }))
    await editorFor('Second')
    await user.click(screen.getByRole('link', { name: e.previous }))
    expect((await editorFor('First')).getText()).toBe('Once upon a time unsaved')
    api.manuscript.saveBody.mockResolvedValue({
      wordCount: 5,
      updatedAt: 'later',
      gained: 0,
      wordsToday: 0,
      sprintWords: null
    })
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(screen.getByText(e.saved)).toBeVisible())
  })
})

describe('direction and formatting', () => {
  it('keeps the writing direction of each chapter', async () => {
    const { user } = await open()
    const page = () => screen.getByRole('textbox', { name: named(e.text, 'First') }).closest('[dir]')
    expect(page()).toHaveAttribute('dir', 'ltr')
    await user.click(screen.getByRole('button', { name: e.rightToLeft }))
    await waitFor(() => expect(page()).toHaveAttribute('dir', 'rtl'))
    expect(api.manuscript.update).toHaveBeenCalledWith(first, { direction: 'rtl' })
  })

  it.each<[keyof typeof e.format, string]>([
    ['bold', 'bold'],
    ['italic', 'italic'],
    ['underline', 'underline'],
    ['strike', 'strike']
  ])('applies %s from the toolbar and saves it', async (label, mark) => {
    const { user, editor } = await open()
    act(() => {
      editor.commands.selectAll()
    })
    const button = screen.getByRole('button', { name: e.format[label] })
    await user.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await act(() => flushPendingEdits())
    expect(await savedText(first)).toContain(`"type":"${mark}"`)
  })

  it('aligns, makes headings and lists without inline styles', async () => {
    const { user, editor } = await open()
    await user.click(screen.getByRole('button', { name: e.format.center }))
    expect(editor.view.dom.querySelector('p')).toHaveAttribute('data-align', 'center')
    await user.click(screen.getByRole('button', { name: e.format.heading }))
    expect(editor.view.dom.querySelector('h2')).toHaveAttribute('data-align', 'center')
    await user.click(screen.getByRole('button', { name: e.format.start }))
    await user.click(screen.getByRole('button', { name: e.format.bulletList }))
    expect(editor.view.dom.querySelector('ul li')).not.toBeNull()
    expect(editor.view.dom.querySelector('[style]:not(.page-gap):not(.page-last)')).toBeNull()
    expect(document.querySelector('style[data-tiptap-style]')).toBeNull()
  })

  it('undoes and redoes', async () => {
    const { user, editor } = await open()
    expect(screen.getByRole('button', { name: e.format.undo })).toBeDisabled()
    await type(editor, ' more')
    await user.click(screen.getByRole('button', { name: e.format.undo }))
    expect(editor.getText()).toBe('Once upon a time')
    await user.click(screen.getByRole('button', { name: e.format.redo }))
    expect(editor.getText()).toBe('Once upon a time more')
  })
})
