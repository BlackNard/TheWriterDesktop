import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { fakeApi, fakeProject } from '../../testApi'
import { named, openWorkspace, sidebar } from '../../workspace/testWorkspace'

const e = en.editor
let api: ReturnType<typeof fakeApi>
let first: string

const paragraph = (text: string): DocNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text }]
})

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  const add = async (title: string) =>
    (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title })).id
  first = await add('First')
  await add('Second')
  await api.manuscript.saveBody(first, {
    type: 'doc',
    content: [paragraph('sea and Sea'), paragraph('the sea')]
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  applyLanguage('en')
})

async function open(strings = en) {
  const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
  const box = await screen.findByRole('textbox', {
    name: named(strings.editor.text, 'First')
  })
  const editor = (box as HTMLElement & { editor: Editor }).editor
  return { user, editor }
}

const find = () => screen.getByRole('textbox', { name: e.find })
const replacement = () => screen.getByRole('textbox', { name: e.replaceWith })
const panel = () => screen.queryByRole('search', { name: e.findPanel })
const count = () => screen.getByTestId('find-count').textContent
const press = (name: string) => screen.getByRole('button', { name })
const lines = (editor: Editor) => editor.getText({ blockSeparator: '\n' })

describe('find and replace', () => {
  it.each(['f', 'h'])('opens with Ctrl+%s ready to type and closes with Escape', async (key) => {
    const { user, editor } = await open()
    expect(panel()).not.toBeInTheDocument()
    await user.keyboard(`{Control>}${key}{/Control}`)
    expect(find()).toHaveFocus()
    await user.type(find(), 'sea')
    expect(editor.view.dom.querySelectorAll('.find-match')).toHaveLength(3)
    await user.keyboard('{Escape}')
    expect(panel()).not.toBeInTheDocument()
    expect(editor.view.dom.querySelectorAll('.find-match')).toHaveLength(0)
  })

  it('counts, steps with Enter and Shift+Enter, and can match case', async () => {
    const { user } = await open()
    await user.click(press(e.findAndReplace))
    await user.type(find(), 'sea')
    expect(count()).toBe('1 / 3')
    await user.keyboard('{Enter}')
    expect(count()).toBe('2 / 3')
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    expect(count()).toBe('1 / 3')
    await user.click(press(e.previousMatch))
    expect(count()).toBe('3 / 3')
    await user.click(press(e.nextMatch))
    expect(count()).toBe('1 / 3')
    await user.click(press(e.matchCase))
    expect(count()).toBe('1 / 2')
    await user.clear(find())
    await user.type(find(), 'zzz')
    expect(count()).toBe('0 / 0')
    expect(press(e.replaceAll)).toBeDisabled()
  })

  it('replaces one and all, each undoable, and saves the result', async () => {
    const { user, editor } = await open()
    await user.click(press(e.findAndReplace))
    await user.type(find(), 'sea')
    await user.type(replacement(), 'lake')
    await user.click(press(e.replace))
    expect(lines(editor)).toBe('lake and Sea\nthe sea')
    await user.click(press(e.replaceAll))
    expect(lines(editor)).toBe('lake and lake\nthe lake')
    await user.click(press(e.format.undo))
    expect(lines(editor)).toBe('lake and Sea\nthe sea')
    await user.click(press(e.format.undo))
    expect(lines(editor)).toBe('sea and Sea\nthe sea')
    await user.click(press(e.format.redo))
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(async () =>
      expect(JSON.stringify((await api.manuscript.get(first)).body)).toContain('lake and Sea')
    )
  })

  it('starts from the selected word', async () => {
    const { user, editor } = await open()
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 4 })
    })
    await user.keyboard('{Control>}f{/Control}')
    expect(find()).toHaveValue('sea')
  })
})

describe('typewriter mode', () => {
  it('keeps the line being written in the middle of the window', async () => {
    const { user, editor } = await open()
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800)
    vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({
      top: 600,
      bottom: 620,
      left: 0,
      right: 0
    })
    act(() => {
      editor.commands.setTextSelection(3)
    })
    expect(scroll).not.toHaveBeenCalled()
    await user.click(press(e.typewriter))
    expect(press(e.typewriter)).toHaveAttribute('aria-pressed', 'true')
    expect(scroll).toHaveBeenLastCalledWith({ top: 210 })
    scroll.mockClear()
    act(() => {
      editor.commands.insertContentAt(3, 'x')
      editor.commands.setTextSelection(5)
    })
    expect(scroll).toHaveBeenCalledWith({ top: 210 })
    expect(editor.view.dom.closest('.writing')).toHaveClass('typewriter')
    await user.click(press(e.typewriter))
    scroll.mockClear()
    act(() => {
      editor.commands.setTextSelection(2)
    })
    expect(scroll).not.toHaveBeenCalled()
  })

  it('stays on in the next chapter', async () => {
    const { user } = await open()
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    await user.click(press(e.typewriter))
    await user.click(screen.getByRole('link', { name: e.next }))
    await screen.findByRole('textbox', { name: named(e.text, 'Second') })
    expect(press(e.typewriter)).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('focus mode', () => {
  it('hides everything but the text until Escape', async () => {
    const { user, editor } = await open()
    await user.click(press(e.focusMode))
    expect(screen.queryByRole('navigation', { name: en.workspace.modules })).not.toBeInTheDocument()
    expect(screen.queryByRole('toolbar', { name: e.formatting })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: en.manuscript.title })).not.toBeInTheDocument()
    expect(screen.getByText(e.saved)).toBeVisible()
    await waitFor(() => expect(editor.view.dom).toHaveFocus())
    expect(screen.getByRole('button', { name: e.leaveFocusMode })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(sidebar()).toBeVisible()
    expect(screen.getByRole('toolbar', { name: e.formatting })).toBeVisible()
  })

  it('closes the find panel before leaving, and keeps the same text', async () => {
    const { user, editor } = await open()
    await user.click(press(e.focusMode))
    await user.keyboard('{Control>}f{/Control}')
    await user.keyboard('{Escape}')
    expect(panel()).not.toBeInTheDocument()
    expect(press(e.leaveFocusMode)).toBeVisible()
    await user.click(press(e.leaveFocusMode))
    expect(sidebar()).toBeVisible()
    expect(editor.isDestroyed).toBe(false)
    expect(editor.view.dom.isConnected).toBe(true)
  })

  it('ends when the editor is left', async () => {
    await open()
    fireEvent.click(press(e.focusMode))
    act(() => {
      fireEvent.click(screen.getByRole('link', { name: 'switch to p2' }))
    })
    expect(useWritingModes.getState().focus).toBe(false)
  })

  it('works in an Arabic window with right to left text', async () => {
    await api.manuscript.update(first, { direction: 'rtl' })
    applyLanguage('ar')
    const { user, editor } = await open(ar)
    expect(editor.view.dom.closest('[dir]')).toHaveAttribute('dir', 'rtl')
    await user.click(press(ar.editor.focusMode))
    await user.keyboard('{Control>}f{/Control}')
    await user.type(screen.getByRole('textbox', { name: ar.editor.find }), 'sea')
    expect(count()).toBe('1 / 3')
    await user.keyboard('{Escape}{Escape}')
    expect(press(ar.editor.focusMode)).toBeVisible()
  })
})
