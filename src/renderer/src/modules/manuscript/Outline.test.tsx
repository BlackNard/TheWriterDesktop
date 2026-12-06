import { WriterError } from '@shared/ipc'
import type { ManuscriptItem, ManuscriptType } from '@shared/types'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useOutlineStore } from '../../state/outlineStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { held, named, openWorkspace } from '../../workspace/testWorkspace'

const m = en.manuscript
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
  useOutlineStore.getState().reset()
})

async function seed(typeKey: ManuscriptType, title: string, parentId: string | null = null) {
  return (await api.manuscript.create('p1', { typeKey, parentId, title })).id
}

async function open() {
  const user = openWorkspace(api, '/project/p1/manuscript')
  await screen.findByRole('heading', { name: en.module.manuscript.title })
  await waitFor(() => expect(screen.queryByText(en.common.loading)).not.toBeInTheDocument())
  return user
}

const outline = () => screen.getByRole('list', { name: m.outline })
const rows = () =>
  within(outline())
    .queryAllByRole('button', { name: new RegExp(`^${named(m.select, '')}`) })
    .map((button) => button.textContent)
const row = (title: string) =>
  within(outline()).getByRole('button', { name: named(m.select, title) })
const node = (title: string) => row(title).closest('[data-node]') as HTMLElement
const details = () => screen.getByRole('complementary', { name: m.details })
const field = (name: string) => within(details()).getByRole('textbox', { name })

describe('the outline', () => {
  it('invites the first chapter and creates it ready to rename', async () => {
    const user = await open()
    expect(screen.getByText(m.empty)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: m.newChapter }))
    await waitFor(() => expect(rows()).toEqual(['Chapter 1']))
    expect(field(m.title)).toHaveValue('Chapter 1')
    await waitFor(() => expect(field(m.title)).toHaveFocus())
  })

  it('has one flat list of chapters and no parts', async () => {
    const user = await open()
    expect(screen.queryByRole('button', { name: /part/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: m.newChapter }))
    await waitFor(() => expect(rows()).toEqual(['Chapter 1']))
    await user.click(screen.getByRole('button', { name: m.newChapter }))
    await waitFor(() => expect(rows()).toEqual(['Chapter 1', 'Chapter 2']))
    const items = await api.manuscript.list('p1')
    expect(items.map((item) => [item.typeKey, item.parentId])).toEqual([
      ['chapter', null],
      ['chapter', null]
    ])
  })

  it('numbers chapters in their current order, in both views', async () => {
    await seed('chapter', 'A')
    await seed('chapter', 'B')
    await seed('chapter', 'C')
    const user = await open()
    const numbered = () =>
      rows().map((title) => `${node(title!).querySelector('.chapter-number')?.textContent} ${title}`)
    expect(numbered()).toEqual(['1 A', '2 B', '3 C'])
    expect(row('B')).toHaveAccessibleDescription('2')
    row('A').focus()
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}')
    await waitFor(() => expect(numbered()).toEqual(['1 B', '2 A', '3 C']))
    await user.click(screen.getByRole('radio', { name: m.cards }))
    expect(numbered()).toEqual(['1 B', '2 A', '3 C'])
  })

  it('changes the status from the row', async () => {
    const id = await seed('chapter', 'A')
    const user = await open()
    await user.selectOptions(
      screen.getByRole('combobox', { name: named(m.statusOf, 'A') }),
      m.statuses.revision
    )
    await waitFor(() =>
      expect(api.manuscript.update).toHaveBeenCalledWith(id, { status: 'revision' })
    )
  })

  it('says when the manuscript cannot be loaded and tries again', async () => {
    api.manuscript.list.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    const user = openWorkspace(api, '/project/p1/manuscript')
    expect(await screen.findByRole('alert')).toHaveTextContent(m.loadFailed)
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await screen.findByText(m.empty)).toBeInTheDocument()
  })

  it('shows a failed change', async () => {
    const user = await open()
    api.manuscript.create.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    await user.click(screen.getByRole('button', { name: m.newChapter }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
  })

  it('switches between list and cards and remembers the choice', async () => {
    await api.manuscript.update(await seed('chapter', 'A'), { synopsis: 'The storm' })
    const user = await open()
    expect(outline()).toHaveClass('outline-list')
    expect(within(outline()).getByText('The storm')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: m.cards }))
    expect(outline()).toHaveClass('outline-cards')
    expect(within(outline()).getByText('The storm')).toBeInTheDocument()
    expect(localStorage.getItem('manuscript.view')).toBe('cards')
  })
})

describe('the inline synopsis', () => {
  const add = (title: string) =>
    within(node(title)).getByRole('button', { name: named(m.addSynopsis, title) })
  const edit = (title: string) =>
    within(node(title)).getByRole('button', { name: named(m.editSynopsis, title) })
  const box = (title: string) =>
    within(node(title)).getByRole('textbox', { name: named(m.synopsisOf, title) })
  const stored = async () => (await api.manuscript.list('p1'))[0].synopsis

  it.each(['list', 'cards'] as const)('is written in place in the %s view', async (view) => {
    localStorage.setItem('manuscript.view', view)
    await seed('chapter', 'A')
    const user = await open()
    await user.click(add('A'))
    expect(box('A')).toHaveFocus()
    expect(box('A')).toHaveAttribute('dir', 'auto')
    await user.type(box('A'), 'The storm')
    await user.keyboard('{Escape}')
    expect(edit('A')).toHaveFocus()
    expect(edit('A')).toHaveTextContent('The storm')
    await waitFor(async () => expect(await stored()).toBe('The storm'))
  })

  it('saves when the field is left and keeps the focus where the writer went', async () => {
    await api.manuscript.update(await seed('chapter', 'A'), { synopsis: 'Old' })
    const user = await open()
    await user.click(edit('A'))
    await user.type(box('A'), ' and new')
    await user.click(row('A'))
    expect(row('A')).toHaveFocus()
    expect(edit('A')).toHaveTextContent('Old and new')
    await waitFor(async () => expect(await stored()).toBe('Old and new'))
    expect(field(m.synopsis)).toHaveValue('Old and new')
  })

  it('stays in place until the click that left it is over', async () => {
    await seed('chapter', 'A')
    await seed('chapter', 'B')
    const user = await open()
    await user.click(add('A'))
    await user.type(box('A'), 'Kept')
    const target = add('B')
    await user.pointer({ keys: '[MouseLeft>]', target })
    expect(box('A')).toBeInTheDocument()
    await waitFor(async () => expect(await stored()).toBe('Kept'))
    await user.pointer({ keys: '[/MouseLeft]', target })
    expect(box('B')).toHaveFocus()
    await waitFor(() => expect(edit('A')).toHaveTextContent('Kept'))
    expect(box('B')).toHaveFocus()
  })

  it('closes when a drag takes over the press that left it', async () => {
    await seed('chapter', 'A')
    await seed('chapter', 'B')
    const user = await open()
    await user.click(add('A'))
    await user.pointer({ keys: '[MouseLeft>]', target: row('B') })
    fireEvent.pointerCancel(row('B'))
    await waitFor(() => expect(add('A')).toBeInTheDocument())
  })

  it('closes at once when left with the keyboard, also after a click inside it', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(add('A'))
    await user.click(box('A'))
    await user.tab()
    expect(add('A')).toBeInTheDocument()
  })

  it('saves and stays open while another window has the focus', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(add('A'))
    await user.type(box('A'), 'Half')
    fireEvent.focusOut(box('A'))
    await waitFor(async () => expect(await stored()).toBe('Half'))
    expect(box('A')).toHaveFocus()
    fireEvent.focusIn(box('A'))
    await user.type(box('A'), ' done')
    await user.keyboard('{Escape}')
    expect(edit('A')).toHaveTextContent('Half done')
    await waitFor(async () => expect(await stored()).toBe('Half done'))
  })

  it('is saved when the window closes while it is being typed', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(add('A'))
    await user.type(box('A'), 'Half a thought')
    await act(() => flushPendingEdits())
    expect(await stored()).toBe('Half a thought')
  })

  it('stops the row from being dragged while text is being selected', async () => {
    await seed('chapter', 'A')
    const user = await open()
    const dragged = () => node('A').querySelector('.node-row')!.getAttribute('draggable')
    expect(dragged()).toBe('true')
    await user.click(add('A'))
    expect(dragged()).toBe('false')
    await user.keyboard('{Escape}')
    expect(dragged()).toBe('true')
    expect(add('A')).toHaveFocus()
  })
})

describe('details', () => {
  it('saves the title and planning fields without a button', async () => {
    const id = await seed('chapter', 'A')
    const user = await open()
    await user.click(row('A'))
    await user.clear(field(m.title))
    await user.type(field(m.title), 'Arrival')
    await user.type(field(m.synopsis), 'She lands')
    await user.type(field(m.purpose), 'Setup')
    await user.type(field(m.emotionalGoal), 'Unease')
    await act(() => flushPendingEdits())
    expect((await api.manuscript.list('p1'))[0]).toMatchObject({
      id,
      title: 'Arrival',
      synopsis: 'She lands',
      purpose: 'Setup',
      emotionalGoal: 'Unease'
    })
    await waitFor(() => expect(rows()).toEqual(['Arrival']))
  })

  it('keeps typed text across selecting another item and never saves an empty title', async () => {
    await seed('chapter', 'A')
    await seed('chapter', 'B')
    const user = await open()
    await user.click(row('A'))
    await user.type(field(m.synopsis), 'Kept')
    await user.clear(field(m.title))
    await user.click(row('B'))
    expect(field(m.synopsis)).toHaveValue('')
    await user.click(row('A'))
    expect(field(m.synopsis)).toHaveValue('Kept')
    expect(field(m.title)).toHaveValue('A')
  })

  it('restores the title when it is erased letter by letter', async () => {
    await seed('chapter', 'Arrival')
    const user = await open()
    await user.click(row('Arrival'))
    await user.click(field(m.title))
    await user.keyboard('{End}{Backspace>7/}')
    expect(field(m.title)).toHaveValue('')
    await user.tab()
    await waitFor(() => expect(field(m.title)).toHaveValue('Arrival'))
    expect((await api.manuscript.list('p1'))[0].title).toBe('Arrival')
  })

  it('does not put old text back while the field is being retyped', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(row('A'))
    const slow = held<ManuscriptItem>()
    api.manuscript.update.mockImplementationOnce(() => slow.promise)
    await user.type(field(m.title), 'b')
    await user.tab()
    await user.clear(field(m.title))
    await act(async () => {
      slow.release((await api.manuscript.list('p1'))[0])
    })
    expect(field(m.title)).toHaveValue('')
  })

  it('gives the focus back to the row, or to New chapter after deleting', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(row('A'))
    await user.click(within(details()).getByRole('button', { name: m.closeDetails }))
    await waitFor(() => expect(row('A')).toHaveFocus())
    await user.click(row('A'))
    await user.click(within(details()).getByRole('button', { name: m.delete }))
    await user.click(screen.getByRole('button', { name: m.deleteConfirm }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: m.newChapter })).toHaveFocus()
    )
  })

  it.each([
    ['en', en, /snapshots/],
    ['ar', ar, /لقطات/]
  ] as const)('warns in %s that snapshots go with a chapter', async (language, words, snapshots) => {
    applyLanguage(language)
    await seed('chapter', 'A')
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(
      await screen.findByRole('button', { name: named(words.manuscript.select, 'A') })
    )
    await user.click(screen.getByRole('button', { name: words.manuscript.delete }))
    expect(screen.getByRole('dialog')).toHaveTextContent(snapshots)
  })

  it('deletes after confirming', async () => {
    await seed('chapter', 'A')
    const user = await open()
    await user.click(row('A'))
    await user.click(within(details()).getByRole('button', { name: m.delete }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: m.deleteConfirm }))
    expect(await screen.findByText(m.empty)).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: m.details })).not.toBeInTheDocument()
  })
})

describe('reordering', () => {
  let second: string

  beforeEach(async () => {
    await seed('chapter', 'A')
    second = await seed('chapter', 'B')
  })

  it('moves with Alt and the arrow keys and announces the new place', async () => {
    const user = await open()
    row('B').focus()
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    await waitFor(() => expect(rows()).toEqual(['B', 'A']))
    expect(api.manuscript.move).toHaveBeenCalledWith(second, null, 0)
    await waitFor(() => expect(row('B')).toHaveFocus())
    expect(screen.getByRole('status')).toHaveTextContent('B moved to position 1 of 2.')
    api.manuscript.move.mockClear()
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    expect(api.manuscript.move).not.toHaveBeenCalled()
  })

  it('does not take the focus later when a keyboard move failed', async () => {
    api.manuscript.move.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    const user = await open()
    row('B').focus()
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    await screen.findByRole('alert')
    await user.click(row('A'))
    await user.type(field(m.synopsis), 'Still typing')
    await act(() => useManuscriptStore.getState().update(second, { status: 'final' }))
    expect(field(m.synopsis)).toHaveFocus()
  })

  it('moves with the buttons in the details', async () => {
    const user = await open()
    await user.click(row('A'))
    expect(within(details()).getByRole('button', { name: m.moveUp })).toBeDisabled()
    await user.click(within(details()).getByRole('button', { name: m.moveDown }))
    await waitFor(() => expect(rows()).toEqual(['B', 'A']))
  })

  const transfer = () => {
    const data = new Map<string, string>()
    return {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      effectAllowed: '',
      dropEffect: ''
    }
  }

  function drag(from: string, to: string, at: { x?: number; y?: number }) {
    const dataTransfer = transfer()
    const target = node(to).querySelector('[data-drop-target]') as HTMLElement
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
      ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
    )
    const source = node(from).querySelector('[data-drop-target]') as HTMLElement
    fireEvent.dragStart(source, { dataTransfer })
    expect(dataTransfer.getData('text/plain')).toBe('')
    const init = { clientX: at.x ?? 50, clientY: at.y ?? 50 }
    const over = new MouseEvent('dragover', { bubbles: true, cancelable: true, ...init })
    Object.defineProperty(over, 'dataTransfer', { value: dataTransfer })
    fireEvent(target, over)
    const drop = new MouseEvent('drop', { bubbles: true, cancelable: true, ...init })
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
    fireEvent(target, drop)
    fireEvent.dragEnd(source, { dataTransfer })
  }

  it('moves by dragging before or after a row', async () => {
    await open()
    drag('B', 'A', { y: 10 })
    await waitFor(() => expect(rows()).toEqual(['B', 'A']))
    drag('B', 'A', { y: 90 })
    await waitFor(() => expect(rows()).toEqual(['A', 'B']))
  })

  it.each<[string, 'en' | 'ar', number]>([
    ['left of a card when writing runs left to right', 'en', 10],
    ['right of a card when writing runs right to left', 'ar', 90]
  ])('puts a card first when dropped on the %s', async (_name, language, x) => {
    localStorage.setItem('manuscript.view', 'cards')
    applyLanguage(language)
    const strings = language === 'ar' ? ar : en
    openWorkspace(api, '/project/p1/manuscript')
    const select = (title: string) =>
      screen.findByRole('button', { name: named(strings.manuscript.select, title) })
    const dataTransfer = transfer()
    const source = (await select('B'))
      .closest('[data-node]')!
      .querySelector('[data-drop-target]') as HTMLElement
    const target = (await select('A'))
      .closest('[data-node]')!
      .querySelector('[data-drop-target]') as HTMLElement
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect)
    fireEvent.dragStart(source, { dataTransfer })
    for (const type of ['dragover', 'drop']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 90 })
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
      fireEvent(target, event)
    }
    await waitFor(() => expect(api.manuscript.move).toHaveBeenCalledWith(second, null, 0))
  })
})
