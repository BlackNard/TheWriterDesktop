import { WriterError } from '@shared/ipc'
import type { ManuscriptType } from '@shared/types'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { currentPath, openWorkspace } from '../../workspace/testWorkspace'

const sc = en.scenes
const fill = (text: string, values: Record<string, number | string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, String(value)), text)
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
})

async function seed(typeKey: ManuscriptType, title: string, parentId: string | null = null) {
  return (await api.manuscript.create('p1', { typeKey, parentId, title })).id
}

async function scene(parentId: string | null, synopsis: string) {
  const id = await seed('scene', 'S', parentId)
  await api.manuscript.update(id, { synopsis })
  return id
}

const stored = async (id: string) =>
  (await api.manuscript.list('p1')).find((item) => item.id === id)!

async function open(query = '') {
  const user = openWorkspace(api, `/project/p1/manuscript/scenes${query}`)
  await screen.findByRole('heading', { level: 1, name: sc.view })
  return user
}

const rail = () => screen.getByRole('navigation', { name: sc.rail })
const entry = (name: string, count: number) =>
  within(rail()).getByRole('link', { name: fill(sc.railEntry, { name, count }) })
const card = (number: number) => screen.getByRole('listitem', { name: fill(sc.card, { number }) })
const cards = () => screen.queryAllByRole('listitem', { name: new RegExp(`^Scene \\d+$`) })
const box = (number: number, name: string) => within(card(number)).getByRole('textbox', { name })
const point = (number: number) => box(number, fill(sc.point, { scene: number, number: 1 }))
const heading = () => screen.getByRole('heading', { level: 2 })

describe('the scene view', () => {
  it('is reached from the chapter list and shows one chapter at a time', async () => {
    const one = await seed('chapter', 'One')
    const two = await seed('chapter', 'Two')
    await scene(one, 'first')
    await scene(two, 'second')
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(
      await screen.findByRole('link', { name: fill(sc.toggle, { name: 'Two', count: 1 }) })
    )
    expect(currentPath()).toBe('/project/p1/manuscript/scenes')
    expect(heading()).toHaveTextContent('Two')
    expect(cards()).toHaveLength(1)
    expect(point(1)).toHaveValue('second')
    await user.click(entry('One', 1))
    expect(heading()).toHaveTextContent('One')
    expect(point(1)).toHaveValue('first')
    expect(entry('One', 1)).toHaveAttribute('aria-current', 'page')
  })

  it('opens from the toolbar on the first chapter and steps through the chapters', async () => {
    await seed('chapter', 'One')
    await seed('chapter', 'Two')
    const user = openWorkspace(api, '/project/p1/manuscript')
    await user.click(await screen.findByRole('link', { name: sc.view }))
    expect(heading()).toHaveTextContent('One')
    expect(screen.queryByRole('link', { name: sc.previousChapter })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: sc.nextChapter }))
    expect(heading()).toHaveTextContent('Two')
    await user.click(screen.getByRole('link', { name: sc.previousChapter }))
    expect(heading()).toHaveTextContent('One')
  })

  it('goes to the writing page of the chapter shown', async () => {
    const one = await seed('chapter', 'One')
    const user = await open()
    await user.click(screen.getByRole('link', { name: sc.openChapter }))
    expect(currentPath()).toBe(`/project/p1/manuscript/${one}`)
  })

  it('adds a card ready to type and saves every field of it', async () => {
    await seed('chapter', 'One')
    const user = await open()
    await user.click(screen.getByRole('button', { name: sc.add }))
    await waitFor(() => expect(point(1)).toHaveFocus())
    await user.keyboard('She arrives')
    await user.type(box(1, fill(sc.headingOf, { number: 1 })), 'The harbour')
    const values = {
      characters: 'Mara',
      place: 'Docks',
      time: 'Night',
      goal: 'Find him',
      conflict: 'Fog',
      outcome: 'Lost'
    }
    for (const [key, value] of Object.entries(values)) {
      await user.type(box(1, sc.fields[key as keyof typeof values]), value)
    }
    await user.selectOptions(
      within(card(1)).getByRole('combobox', { name: fill(sc.readinessOf, { number: 1 }) }),
      sc.readiness.ready
    )
    await user.selectOptions(
      within(card(1)).getByRole('combobox', { name: fill(sc.colourOf, { number: 1 }) }),
      sc.colours.green
    )
    await act(() => flushPendingEdits())
    const saved = (await api.manuscript.list('p1')).find((item) => item.typeKey === 'scene')
    expect(saved).toMatchObject({
      ...values,
      heading: 'The harbour',
      synopsis: 'She arrives',
      readiness: 'ready',
      colour: 'green'
    })
    expect(card(1)).toHaveAttribute('data-colour', 'green')
  })

  it('reorders cards with the buttons', async () => {
    const one = await seed('chapter', 'One')
    await scene(one, 'first')
    await scene(one, 'second')
    const user = await open()
    await user.click(
      within(card(1)).getByRole('button', { name: fill(sc.moveDown, { number: 1 }) })
    )
    await waitFor(() => expect(point(1)).toHaveValue('second'))
    expect(point(2)).toHaveValue('first')
  })

  it('sends a card to another chapter or to the unplaced list', async () => {
    const one = await seed('chapter', 'One')
    const two = await seed('chapter', 'Two')
    await scene(two, 'waiting')
    const moving = await scene(one, 'moving')
    const parked = await scene(one, 'parked')
    const user = await open()
    const target = () =>
      within(card(1)).getByRole('combobox', { name: fill(sc.moveTo, { number: 1 }) })
    await user.selectOptions(target(), two)
    await waitFor(() => expect(entry('Two', 2)).toBeInTheDocument())
    expect(await stored(moving)).toMatchObject({ parentId: two, position: 1 })
    await user.selectOptions(target(), 'unplaced')
    await waitFor(() => expect(entry(sc.unplaced, 1)).toBeInTheDocument())
    expect((await stored(parked)).parentId).toBeNull()
    expect(screen.getByText(sc.empty)).toBeInTheDocument()
  })

  it('holds unplaced scenes apart from the chapters', async () => {
    const one = await seed('chapter', 'One')
    const user = await open()
    await user.click(entry(sc.unplaced, 0))
    expect(heading()).toHaveTextContent(sc.unplaced)
    await user.click(screen.getByRole('button', { name: sc.add }))
    await waitFor(() => expect(point(1)).toHaveFocus())
    await user.keyboard('A loose idea')
    await act(() => flushPendingEdits())
    await user.selectOptions(
      within(card(1)).getByRole('combobox', { name: fill(sc.moveTo, { number: 1 }) }),
      one
    )
    await waitFor(() => expect(entry('One', 1)).toBeInTheDocument())
    expect(entry(sc.unplaced, 0)).toBeInTheDocument()
  })

  it('keeps unplaced scenes out of the chapter list, the book and chapter numbers', async () => {
    await seed('chapter', 'One')
    await scene(null, 'loose')
    await seed('chapter', 'Two')
    const user = openWorkspace(api, '/project/p1/manuscript')
    const outline = await screen.findByRole('list', { name: en.manuscript.outline })
    const titles = () => [...outline.querySelectorAll('.node-title')].map((node) => node.textContent)
    await waitFor(() => expect(titles()).toEqual(['One', 'Two']))
    within(outline).getByRole('button', { name: fill(en.manuscript.select, { name: 'Two' }) }).focus()
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}')
    await waitFor(() => expect(titles()).toEqual(['Two', 'One']))
    expect(screen.getByRole('status')).toHaveTextContent('Two moved to position 1 of 2.')
    await user.click(screen.getByRole('button', { name: en.manuscript.newChapter }))
    await waitFor(() => expect(titles()).toEqual(['Two', 'One', 'Chapter 3']))
  })

  const transfer = () => ({ setData: vi.fn(), getData: () => '', effectAllowed: '', dropEffect: '' })

  function drag(from: HTMLElement, to: HTMLElement, y: number) {
    const dataTransfer = transfer()
    vi.spyOn(to, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 100
    } as DOMRect)
    const handle = from.querySelector('[draggable="true"]') as HTMLElement
    fireEvent.dragStart(handle, { dataTransfer })
    for (const type of ['dragover', 'drop']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y })
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
      fireEvent(to, event)
    }
    fireEvent.dragEnd(handle, { dataTransfer })
  }

  it('drags a card before another and onto a chapter in the rail', async () => {
    const one = await seed('chapter', 'One')
    const two = await seed('chapter', 'Two')
    await scene(one, 'first')
    const second = await scene(one, 'second')
    await open()
    drag(card(2), card(1), 10)
    await waitFor(() => expect(point(1)).toHaveValue('second'))
    drag(card(1), entry('Two', 0), 50)
    await waitFor(() => expect(entry('Two', 1)).toBeInTheDocument())
    expect((await stored(second)).parentId).toBe(two)
  })

  it('finds cards in every chapter by words or character and opens them', async () => {
    const one = await seed('chapter', 'One')
    const two = await seed('chapter', 'Two')
    await scene(one, 'a letter')
    const wanted = await scene(two, 'a knock')
    await api.manuscript.update(wanted, { characters: 'Mara' })
    const user = await open()
    await user.type(screen.getByRole('searchbox', { name: sc.search }), 'mara')
    const results = screen.getByRole('list', { name: sc.results })
    expect(within(results).getAllByRole('link')).toHaveLength(1)
    expect(cards()).toHaveLength(0)
    await user.click(within(results).getByRole('link'))
    expect(heading()).toHaveTextContent('Two')
    expect(screen.getByRole('searchbox', { name: sc.search })).toHaveValue('')
    await waitFor(() => expect(box(1, fill(sc.headingOf, { number: 1 }))).toHaveFocus())
  })

  it('filters by status and says when nothing matches', async () => {
    const one = await seed('chapter', 'One')
    await scene(one, 'draft idea')
    await api.manuscript.update(await scene(null, 'finished'), { readiness: 'written' })
    const user = await open()
    const filter = screen.getByRole('combobox', { name: sc.filter })
    await user.selectOptions(filter, sc.readiness.written)
    const results = screen.getByRole('list', { name: sc.results })
    expect(within(results).getByRole('link')).toHaveTextContent('finished')
    expect(within(results).getByRole('link')).toHaveTextContent(sc.unplaced)
    await user.selectOptions(filter, sc.readiness.ready)
    expect(screen.getByText(sc.noResults)).toBeInTheDocument()
  })

  it('asks before deleting a card that holds only details', async () => {
    const one = await seed('chapter', 'One')
    const id = await seed('scene', 'S', one)
    await api.manuscript.update(id, { place: 'Docks' })
    const user = await open()
    await user.click(within(card(1)).getByRole('button', { name: fill(sc.delete, { number: 1 }) }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: sc.deleteConfirm })
    )
    await waitFor(() => expect(cards()).toHaveLength(0))
  })

  it('shows a move that failed and leaves the card where it was', async () => {
    const one = await seed('chapter', 'One')
    await scene(one, 'stays')
    const user = await open()
    api.manuscript.move.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    await user.selectOptions(
      within(card(1)).getByRole('combobox', { name: fill(sc.moveTo, { number: 1 }) }),
      'unplaced'
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(point(1)).toHaveValue('stays')
  })

  it('links to the view from the plan beside the chapter being written', async () => {
    const one = await seed('chapter', 'One')
    const user = openWorkspace(api, `/project/p1/manuscript/${one}`)
    await screen.findByRole('textbox', { name: fill(en.editor.text, { name: 'One' }) })
    await user.click(screen.getByRole('button', { name: sc.plan }))
    await user.click(screen.getByRole('link', { name: sc.openView }))
    expect(heading()).toHaveTextContent('One')
  })

  it('leaves a text drag inside a card to the browser', async () => {
    const one = await seed('chapter', 'One')
    await scene(one, 'first')
    await open()
    for (const type of ['dragover', 'drop']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: transfer() })
      fireEvent(box(1, sc.fields.goal), event)
      expect(event.defaultPrevented).toBe(false)
    }
  })

  it('focuses a new card once, not again after coming back to its chapter', async () => {
    await seed('chapter', 'One')
    await seed('chapter', 'Two')
    const user = await open()
    await user.click(screen.getByRole('button', { name: sc.add }))
    await waitFor(() => expect(point(1)).toHaveFocus())
    await user.click(entry('Two', 0))
    await user.click(entry('One', 1))
    await act(async () => {})
    expect(point(1)).not.toHaveFocus()
  })

  it('finds Arabic words typed without vowel marks', async () => {
    const one = await seed('chapter', 'One')
    await scene(one, 'رِسَالَةٌ')
    const user = await open()
    await user.type(screen.getByRole('searchbox', { name: sc.search }), 'رساله')
    expect(
      within(screen.getByRole('list', { name: sc.results })).getAllByRole('link')
    ).toHaveLength(1)
  })

  it('starts on the unplaced list when there is no chapter', async () => {
    await open()
    expect(heading()).toHaveTextContent(sc.unplaced)
  })
})
