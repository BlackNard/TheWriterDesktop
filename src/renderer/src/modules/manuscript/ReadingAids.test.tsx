import type { DocNode } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSprintStore } from '../../state/sprintStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { useWritingModes } from '../../state/writingModes'
import { useWritingStore } from '../../state/writingStore'
import { fakeApi, fakeProject } from '../../testApi'
import { named, openWorkspace } from '../../workspace/testWorkspace'

const r = en.readability
const o = en.overused
let api: ReturnType<typeof fakeApi>
let first: string

const doc = (text: string): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
})

const TEXT = 'The harbour slept. The harbour woke slowly. harbour harbour harbour harbour tide tide tide'

beforeEach(async () => {
  api = fakeApi([fakeProject('p1', 'One')])
  first = (await api.manuscript.create('p1', { typeKey: 'chapter', parentId: null, title: 'First' })).id
  await api.manuscript.saveBody(first, doc(TEXT))
  api.manuscript.saveBody.mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useWritingModes.getState().reset()
  useWritingStore.getState().reset()
  applyLanguage('en')
})

async function editorFor(name: string, template = en.editor.text): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: named(template, name) })
  return (box as HTMLElement & { editor: Editor }).editor
}

const replace = (editor: Editor, text: string) =>
  act(() => {
    editor.chain().selectAll().insertContent(text).run()
  })

async function open() {
  const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
  const editor = await editorFor('First')
  return { user, editor }
}

const toggle = (name: string) => screen.getByRole('button', { name })
const panel = (name: string) => screen.queryByRole('complementary', { name })
const measure = (label: string) =>
  within(panel(r.title)!).getByText(label).nextElementSibling!.textContent
const marks = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('.overused-word')].map((element) => element.textContent)
const listed = () =>
  within(panel(o.title)!)
    .queryAllByRole('listitem')
    .map((item) => [...item.children].map((child) => child.textContent))
const used = (number: string) => o.used.replace('{{number}}', number)

describe('the reading aid behind the sprint panel', () => {
  const sprint = () => toggle(en.sprint.title)

  afterEach(() => useSprintStore.getState().reset())

  it.each([r.title, o.title])('brings %s back when the sprint panel closes', async (aid) => {
    const { user } = await open()
    await user.click(toggle(aid))
    await user.click(sprint())
    expect(panel(aid)).not.toBeInTheDocument()
    await user.click(sprint())
    expect(panel(aid)).toBeVisible()
    expect(toggle(aid)).toHaveAttribute('aria-pressed', 'true')
  })

  it('brings it back when a sprint starts', async () => {
    const { user, editor } = await open()
    await user.click(toggle(r.title))
    await user.click(sprint())
    await user.click(
      within(panel(en.sprint.title)!).getByRole('button', { name: en.sprint.start })
    )
    await waitFor(() => expect(panel(en.sprint.title)).not.toBeInTheDocument())
    expect(panel(r.title)).toBeVisible()
    await waitFor(() => expect(editor.view.dom).toHaveFocus())
  })

  it('remembers it for the next page while the sprint panel is open', async () => {
    const { user } = await open()
    await user.click(toggle(r.title))
    await user.click(sprint())
    cleanup()
    await open()
    expect(panel(r.title)).toBeVisible()
  })

  it('brings nothing back after snapshots forgot it', async () => {
    const { user } = await open()
    await user.click(toggle(r.title))
    await user.click(toggle(en.snapshots.title))
    await user.click(sprint())
    await user.click(sprint())
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })
})

describe('the readability panel', () => {
  it('stays away until asked for and closes again', async () => {
    const { user } = await open()
    expect(panel(r.title)).not.toBeInTheDocument()
    await user.click(toggle(r.title))
    expect(panel(r.title)).toBeVisible()
    expect(toggle(r.title)).toHaveAttribute('aria-pressed', 'true')
    await user.click(toggle(r.title))
    expect(panel(r.title)).not.toBeInTheDocument()
  })

  it('shows the measures of left to right text', async () => {
    const { user } = await open()
    await user.click(toggle(r.title))
    expect(measure(r.sentences)).toBe('3')
    expect(measure(r.paragraphs)).toBe('1')
    expect(measure(r.longestSentence)).toBe('7')
    expect(measure(r.averageSentence)).toBe('4.7')
    expect(measure(r.longSentences)).toBe('0%')
    expect(measure(r.readingTime)).toBe(r.seconds.replace('{{seconds}}', '4'))
    expect(measure(r.ease)).toBe(`75.2 · ${r.easeBand.easy}`)
    expect(within(panel(r.title)!).getByText(r.grade)).toBeVisible()
    expect(within(panel(r.title)!).getByText(r.adverbs)).toBeVisible()
    expect(within(panel(r.title)!).queryByText(r.lix)).not.toBeInTheDocument()
  })

  it('shows the right to left measures as soon as the direction changes', async () => {
    const { user } = await open()
    await user.click(toggle(r.title))
    await user.click(toggle(en.editor.rightToLeft))
    await waitFor(() => expect(within(panel(r.title)!).getByText(r.lix)).toBeVisible())
    expect(within(panel(r.title)!).getByText(r.vowelMarks)).toBeVisible()
    expect(within(panel(r.title)!).getByText(r.longWords)).toBeVisible()
    expect(within(panel(r.title)!).queryByText(r.ease)).not.toBeInTheDocument()
  })

  it('follows the text after a pause in typing', async () => {
    const { user, editor } = await open()
    await user.click(toggle(r.title))
    await replace(editor, 'One. Two. Three. Four. Five.')
    expect(measure(r.sentences)).toBe('3')
    await waitFor(() => expect(measure(r.sentences)).toBe('5'), { timeout: 3000 })
    await replace(editor, 'too short')
    expect(await within(panel(r.title)!).findByText(r.tooShort, {}, { timeout: 3000 })).toBeVisible()
  })

  it('speaks Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    await editorFor('First', ar.editor.text)
    await user.click(toggle(ar.readability.title))
    const shown = panel(ar.readability.title)!
    expect(within(shown).getByText(ar.readability.sentences)).toBeVisible()
    expect(within(shown).getByText(ar.readability.sentences).nextElementSibling).toHaveTextContent(
      (3).toLocaleString('ar')
    )
  })
})

describe('overused words', () => {
  it('highlights them with their counts and lists the most used first', async () => {
    const { user, editor } = await open()
    expect(marks(editor)).toEqual([])
    await user.click(toggle(o.title))
    expect(listed()).toEqual([['harbour', '6']])
    expect(marks(editor)).toHaveLength(6)
    expect(editor.view.dom.querySelector('.overused-word')).toHaveAttribute('title', used('6'))
    await user.click(toggle(o.title))
    expect(panel(o.title)).not.toBeInTheDocument()
    expect(marks(editor)).toEqual([])
  })

  it('moves the threshold one use at a time and applies it at once', async () => {
    const { user, editor } = await open()
    await user.click(toggle(o.title))
    const shown = within(panel(o.title)!)
    expect(shown.getByRole('status')).toHaveTextContent('5')
    await user.click(shown.getByRole('button', { name: o.raise }))
    expect(shown.getByRole('status')).toHaveTextContent('6')
    expect(shown.getByText(o.none)).toBeVisible()
    expect(marks(editor)).toEqual([])
    for (let step = 0; step < 4; step += 1) {
      await user.click(shown.getByRole('button', { name: o.lower }))
    }
    expect(listed()).toEqual([
      ['harbour', '6'],
      ['tide', '3']
    ])
    expect(marks(editor)).toHaveLength(9)
  })

  it('never changes the text or saves anything', async () => {
    const { user, editor } = await open()
    const before = editor.state.doc
    await user.click(toggle(o.title))
    await user.click(within(panel(o.title)!).getByRole('button', { name: o.lower }))
    await user.click(toggle(o.title))
    await act(() => flushPendingEdits())
    expect(editor.state.doc).toBe(before)
    expect(api.manuscript.saveBody).not.toHaveBeenCalled()
  })

  it('recounts after a pause in typing', async () => {
    const { user, editor } = await open()
    await user.click(toggle(o.title))
    await replace(editor, 'lantern lantern lantern lantern lantern lantern')
    await waitFor(() => expect(listed()).toEqual([['lantern', '6']]), { timeout: 3000 })
    await waitFor(() => expect(marks(editor)).toHaveLength(6), { timeout: 3000 })
  })

  it('works on the free writing page', async () => {
    const free = await api.manuscript.freePage('p1')
    await api.manuscript.saveBody(free.id, doc(TEXT))
    const user = openWorkspace(api, '/project/p1/manuscript/free')
    const editor = await editorFor(en.free.title)
    await user.click(toggle(o.title))
    expect(marks(editor)).toHaveLength(6)
  })

  it('speaks Arabic', async () => {
    applyLanguage('ar')
    const user = openWorkspace(api, `/project/p1/manuscript/${first}`)
    const editor = await editorFor('First', ar.editor.text)
    await user.click(toggle(ar.overused.title))
    expect(editor.view.dom.querySelector('.overused-word')).toHaveAttribute(
      'title',
      ar.overused.used.replace('{{number}}', (6).toLocaleString('ar'))
    )
  })
})

describe('the side of the writing page', () => {
  it('holds one panel at a time', async () => {
    const { user, editor } = await open()
    await user.click(toggle(o.title))
    await user.click(toggle(r.title))
    expect(panel(o.title)).not.toBeInTheDocument()
    expect(marks(editor)).toEqual([])
    await user.click(toggle(en.snapshots.title))
    expect(panel(r.title)).not.toBeInTheDocument()
    expect(panel(en.snapshots.title)).toBeVisible()
    await user.click(toggle(o.title))
    expect(panel(en.snapshots.title)).not.toBeInTheDocument()
    expect(panel(o.title)).toBeVisible()
  })

  it('clears away in focus mode and comes back after it', async () => {
    const { user, editor } = await open()
    await user.click(toggle(o.title))
    await user.click(toggle(en.editor.focusMode))
    expect(panel(o.title)).not.toBeInTheDocument()
    expect(marks(editor)).toEqual([])
    await user.click(screen.getByRole('button', { name: en.editor.leaveFocusMode }))
    expect(panel(o.title)).toBeVisible()
    expect(marks(editor)).toHaveLength(6)
  })

  it('remembers the chosen reading panel and the threshold', async () => {
    const { user } = await open()
    await user.click(toggle(o.title))
    await user.click(within(panel(o.title)!).getByRole('button', { name: o.lower }))
    cleanup()
    useManuscriptStore.getState().reset()
    const again = await open()
    expect(panel(o.title)).toBeVisible()
    expect(within(panel(o.title)!).getByRole('status')).toHaveTextContent('4')
    await again.user.click(toggle(r.title))
    cleanup()
    useManuscriptStore.getState().reset()
    await open()
    expect(panel(r.title)).toBeVisible()
  })

  it.each([
    ['after closing', [r.title, r.title]],
    ['after turning to the snapshots', [r.title, en.snapshots.title]]
  ])('opens with nothing beside the page %s', async (_when, clicks) => {
    const { user } = await open()
    for (const name of clicks) await user.click(toggle(name))
    cleanup()
    useManuscriptStore.getState().reset()
    await open()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it.each([
    ['500', '99', o.raise],
    ['-2', '1', o.lower],
    ['many', '5', null]
  ])('reads a stored threshold of %s as %s', async (stored, shown, stopped) => {
    localStorage.setItem('writing.overusedThreshold', stored)
    const { user } = await open()
    await user.click(toggle(o.title))
    expect(within(panel(o.title)!).getByRole('status')).toHaveTextContent(shown)
    if (stopped) expect(within(panel(o.title)!).getByRole('button', { name: stopped })).toBeDisabled()
  })

  it('works when nothing can be remembered', async () => {
    const refuse = () => {
      throw new Error('blocked')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse)
    const { user } = await open()
    await user.click(toggle(o.title))
    await user.click(within(panel(o.title)!).getByRole('button', { name: o.lower }))
    expect(within(panel(o.title)!).getByRole('status')).toHaveTextContent('4')
  })
})
