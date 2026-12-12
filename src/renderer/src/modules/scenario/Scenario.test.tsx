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
const ev = en.events
const p = en.plan
const fill = (text: string, values: Record<string, number | string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, String(value)), text)
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('style')
  Reflect.deleteProperty(document, 'elementFromPoint')
  resetSaves()
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function seed(typeKey: ManuscriptType, title: string, parentId: string | null = null) {
  return (await api.manuscript.create('p1', { typeKey, parentId, title })).id
}

async function card(typeKey: 'scene' | 'event', synopsis: string, parentId: string | null = null) {
  const id = await seed(typeKey, 'S', parentId)
  await api.manuscript.update(id, { synopsis })
  return id
}

const list = () => api.manuscript.list('p1')
const stored = async (id: string) => (await list()).find((item) => item.id === id)!

async function open(view: 'scenes' | 'events') {
  const user = openWorkspace(api, `/project/p1/plot/${view}`)
  await screen.findByRole('link', { name: p.scenes })
  await waitFor(() => expect(screen.queryByText(en.common.loading)).not.toBeInTheDocument())
  return user
}

const sheet = (strings: typeof ev | typeof sc, number: number) =>
  screen.getByRole('listitem', { name: fill(strings.card, { number }) })
const point = (strings: typeof ev | typeof sc, number: number) =>
  screen.getByRole('textbox', {
    name: fill(strings.point, { [strings === sc ? 'scene' : 'event']: number, number: 1 })
  })
const points = () =>
  screen.queryAllByRole('textbox', { name: /point 1$/ }).map((box) => (box as HTMLTextAreaElement).value)
const button = (name: string) => screen.getByRole('button', { name })
const label = (name: string) => screen.getByRole('region', { name })
const BOX = { left: 0, top: 0, width: 100, height: 100 } as DOMRect

function send(target: EventTarget, type: string, x: number, y: number) {
  act(() => {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
    )
  })
}

const lift = (from: Element) => send(from.querySelector('.drag-handle') ?? from, 'pointerdown', 0, 0)

function over(target: Element, y: number) {
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => target })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(BOX)
  send(window, 'pointermove', 50, y)
}

const release = (y = 10) => send(window, 'pointerup', 50, y)

function drag(from: Element, to: Element, y: number) {
  lift(from)
  over(to, y)
  release()
}

const head = (name: string) => label(name).querySelector('[data-head]') as HTMLElement
const carried = () => document.querySelector('.drag-float')
const escape = () => act(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
})

describe('the scenario page', () => {
  it('opens on events and switches to scenes', async () => {
    const user = openWorkspace(api, '/project/p1/plot')
    expect(await screen.findByText(ev.empty)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: p.events })).toHaveAttribute('aria-current', 'page')
    await user.click(screen.getByRole('link', { name: p.scenes }))
    expect(currentPath()).toBe('/project/p1/plot/scenes')
    expect(screen.getByText(sc.empty)).toBeInTheDocument()
  })

  it('leaves the chapters page without scene planning', async () => {
    const chapter = await seed('chapter', 'One')
    await card('scene', 'planned')
    const user = openWorkspace(api, '/project/p1/manuscript')
    const outline = await screen.findByRole('list', { name: en.manuscript.outline })
    await waitFor(() => expect(outline.querySelectorAll('[data-node]')).toHaveLength(1))
    expect(screen.queryByRole('link', { name: /scene/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: fill(en.manuscript.write, { name: 'One' }) }))
    expect(currentPath()).toBe(`/project/p1/manuscript/${chapter}`)
    await screen.findByRole('textbox', { name: fill(en.editor.text, { name: 'One' }) })
    expect(screen.queryByRole('button', { name: /scene/i })).not.toBeInTheDocument()
  })

  it('keeps planning out of the chapters', async () => {
    await seed('scenegroup', 'Act')
    await card('event', 'flood')
    openWorkspace(api, '/project/p1/manuscript')
    expect(await screen.findByText(en.manuscript.empty)).toBeInTheDocument()
  })
})

describe('the scenes board', () => {
  it('adds a free scene ready to type and keeps every field', async () => {
    const user = await open('scenes')
    await user.click(button(sc.add))
    await waitFor(() => expect(point(sc, 1)).toHaveFocus())
    await user.keyboard('She arrives')
    const inside = within(sheet(sc, 1))
    await user.type(inside.getByRole('textbox', { name: fill(sc.headingOf, { number: 1 }) }), 'Pier')
    await user.type(inside.getByRole('textbox', { name: sc.fields.characters }), 'Mara')
    await user.selectOptions(
      inside.getByRole('combobox', { name: fill(sc.readinessOf, { number: 1 }) }),
      sc.readiness.ready
    )
    await user.selectOptions(
      inside.getByRole('combobox', { name: fill(sc.colourOf, { number: 1 }) }),
      p.colours.green
    )
    await act(() => flushPendingEdits())
    expect((await list())[0]).toMatchObject({
      typeKey: 'scene',
      parentId: null,
      synopsis: 'She arrives',
      heading: 'Pier',
      characters: 'Mara',
      readiness: 'ready',
      colour: 'green'
    })
  })

  it('numbers scenes straight through labels and free cards', async () => {
    await card('scene', 'first')
    const group = await seed('scenegroup', 'Act')
    await card('scene', 'second', group)
    await card('scene', 'third')
    await open('scenes')
    expect(points()).toEqual(['first', 'second', 'third'])
    expect(within(label('Act')).getByRole('listitem', { name: fill(sc.card, { number: 2 }) })).toBeInTheDocument()
    expect(sheet(sc, 3)).toBeInTheDocument()
  })

  it('groups selected scenes that follow each other', async () => {
    await card('scene', 'a')
    await card('scene', 'b')
    await card('scene', 'c')
    const user = await open('scenes')
    const pick = (number: number) =>
      screen.getByRole('checkbox', { name: fill(sc.select, { number }) })
    expect(button(sc.group)).toBeDisabled()
    await user.click(pick(1))
    await user.click(pick(3))
    expect(button(sc.group)).toBeDisabled()
    expect(screen.getByText(sc.groupHint)).toBeInTheDocument()
    await user.click(pick(3))
    await user.click(pick(2))
    await user.click(button(sc.group))
    const name = fill(sc.labelDefault, { number: 1 })
    await waitFor(() => expect(label(name)).toBeInTheDocument())
    expect(within(label(name)).getAllByRole('listitem', { name: /^Scene \d+$/ })).toHaveLength(2)
    await waitFor(() =>
      expect(within(label(name)).getByRole('textbox', { name: sc.labelTitle })).toHaveFocus()
    )
    expect(points()).toEqual(['a', 'b', 'c'])
  })

  it('renames a label, adds to it and removes it without losing scenes', async () => {
    const user = await open('scenes')
    await user.click(button(sc.addLabel))
    const title = await screen.findByRole('textbox', { name: sc.labelTitle })
    await user.clear(title)
    await user.type(title, 'Act one')
    await user.tab()
    await waitFor(() => expect(label('Act one')).toBeInTheDocument())
    await user.click(button(fill(sc.addTo, { name: 'Act one' })))
    await waitFor(() => expect(point(sc, 1)).toHaveFocus())
    await user.keyboard('kept')
    await user.click(button(fill(sc.removeLabel, { name: 'Act one' })))
    await waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument())
    await act(() => flushPendingEdits())
    expect((await list()).map((item) => [item.typeKey, item.parentId, item.synopsis])).toEqual([
      ['scene', null, 'kept']
    ])
  })

  it('moves scenes into and out of a label, and moves a label as a block', async () => {
    const group = await seed('scenegroup', 'Act')
    await card('scene', 'inside', group)
    const loose = await card('scene', 'loose')
    const user = await open('scenes')
    const target = (number: number) =>
      within(sheet(sc, number)).getByRole('combobox', { name: fill(sc.moveTo, { number }) })
    await user.selectOptions(target(2), group)
    await waitFor(async () => expect((await stored(loose)).parentId).toBe(group))
    await waitFor(() => expect(within(label('Act')).getAllByRole('textbox', { name: /point 1$/ })).toHaveLength(2))
    await user.selectOptions(target(1), 'free')
    await waitFor(() => expect(points()).toEqual(['loose', 'inside']))
    await user.click(button(fill(sc.labelDown, { name: 'Act' })))
    await waitFor(() => expect(points()).toEqual(['inside', 'loose']))
  })

  it('drags a card before another, into a label and a label before a card', async () => {
    const first = await card('scene', 'first')
    await card('scene', 'second')
    const group = await seed('scenegroup', 'Act')
    await open('scenes')
    drag(sheet(sc, 2), sheet(sc, 1), 10)
    await waitFor(() => expect(points()).toEqual(['second', 'first']))
    drag(sheet(sc, 2), head('Act'), 50)
    await waitFor(async () => expect((await stored(first)).parentId).toBe(group))
    drag(head('Act'), sheet(sc, 1), 10)
    await waitFor(() => expect(points()).toEqual(['first', 'second']))
  })

  it('gives each label its own colour', async () => {
    const group = await seed('scenegroup', 'Act')
    const user = await open('scenes')
    const colour = screen.getByRole('combobox', { name: fill(sc.labelColour, { name: 'Act' }) })
    await user.selectOptions(colour, p.colours.blue)
    await waitFor(async () => expect((await stored(group)).colour).toBe('blue'))
    expect(label('Act')).toHaveAttribute('data-colour', 'blue')
  })

  it('lets a card or label be grabbed anywhere but on its fields', async () => {
    await card('scene', 'a')
    await seed('scenegroup', 'Act')
    await open('scenes')
    const attempt = (from: Element) => {
      send(from, 'pointerdown', 0, 0)
      over(head('Act'), 50)
      const lifted = carried() !== null
      escape()
      return lifted
    }
    expect(attempt(within(sheet(sc, 1)).getByText(fill(sc.card, { number: 1 })))).toBe(true)
    expect(attempt(point(sc, 1))).toBe(false)
    expect(attempt(head('Act'))).toBe(true)
    expect(attempt(within(head('Act')).getByRole('textbox', { name: sc.labelTitle }))).toBe(false)
  })

  it('drags a scene out of a label, before it or to the very end', async () => {
    const group = await seed('scenegroup', 'Act')
    const first = await card('scene', 'first', group)
    const second = await card('scene', 'second', group)
    await open('scenes')
    drag(sheet(sc, 1), head('Act'), 10)
    await waitFor(async () => expect((await stored(first)).parentId).toBeNull())
    expect((await stored(first)).position).toBeLessThan((await stored(group)).position)
    expect(screen.queryByText(sc.dropEnd)).not.toBeInTheDocument()
    lift(sheet(sc, 2))
    over(head('Act'), 50)
    over(screen.getByText(sc.dropEnd), 50)
    expect(within(label('Act')).queryByRole('textbox', { name: /point 1$/ })).not.toBeInTheDocument()
    expect(api.manuscript.move).toHaveBeenCalledTimes(1)
    release()
    await waitFor(async () => expect((await stored(second)).parentId).toBeNull())
    expect((await stored(second)).position).toBeGreaterThan((await stored(group)).position)
    expect(screen.queryByText(sc.dropEnd)).not.toBeInTheDocument()
  })

  it('shows a scene inside a label before it is released there', async () => {
    const group = await seed('scenegroup', 'Act')
    await card('scene', 'inside', group)
    const loose = await card('scene', 'loose')
    await open('scenes')
    lift(sheet(sc, 2))
    over(head('Act'), 50)
    const inside = within(label('Act')).getAllByRole('textbox', { name: /point 1$/ })
    expect(inside.map((box) => (box as HTMLTextAreaElement).value)).toEqual(['loose', 'inside'])
    expect(sheet(sc, 1)).toHaveAttribute('data-lifted', 'true')
    expect((await stored(loose)).parentId).toBeNull()
    release()
    await waitFor(async () => expect((await stored(loose)).parentId).toBe(group))
  })

  it('searches across labels and opens the card found', async () => {
    const group = await seed('scenegroup', 'Act')
    await card('scene', 'a letter')
    await api.manuscript.update(await card('scene', 'a knock', group), { characters: 'Mara' })
    const user = await open('scenes')
    await user.type(screen.getByRole('searchbox', { name: sc.search }), 'mara')
    const results = screen.getByRole('list', { name: p.results })
    expect(within(results).getByRole('button')).toHaveTextContent('Act')
    await user.click(within(results).getByRole('button'))
    expect(screen.getByRole('searchbox', { name: sc.search })).toHaveValue('')
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: fill(sc.headingOf, { number: 1 }) })).toHaveFocus()
    )
  })

  it('shows a new card or label even while searching or filtering', async () => {
    await card('scene', 'old')
    const user = await open('scenes')
    const search = screen.getByRole('searchbox', { name: sc.search })
    const filter = screen.getByRole('combobox', { name: sc.filter })
    await user.click(screen.getByRole('checkbox', { name: fill(sc.select, { number: 1 }) }))
    await user.type(search, 'zzz')
    expect(button(sc.group)).toBeDisabled()
    await user.click(button(sc.add))
    expect(search).toHaveValue('')
    await waitFor(() => expect(point(sc, 2)).toHaveFocus())
    await user.selectOptions(filter, sc.readiness.written)
    await user.click(button(sc.addLabel))
    expect(filter).toHaveValue('')
    await waitFor(() => expect(screen.getByRole('textbox', { name: sc.labelTitle })).toHaveFocus())
  })

  it('moves a scene from the keyboard only once the label is confirmed', async () => {
    const first = await seed('scenegroup', 'One')
    const second = await seed('scenegroup', 'Two')
    const loose = await card('scene', 'loose')
    await open('scenes')
    const target = () => screen.getByRole('combobox', { name: fill(sc.moveTo, { number: 1 }) })
    const browse = (value: string) => {
      fireEvent.keyDown(target(), { key: 'ArrowDown' })
      fireEvent.change(target(), { target: { value } })
    }
    browse(first)
    browse(second)
    expect(api.manuscript.move).not.toHaveBeenCalled()
    expect(target()).toHaveValue(second)
    fireEvent.blur(target())
    expect(target()).toHaveValue('')
    browse(second)
    fireEvent.keyDown(target(), { key: 'Enter' })
    await waitFor(async () => expect((await stored(loose)).parentId).toBe(second))
    expect(api.manuscript.move).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: fill(sc.headingOf, { number: 1 }) })).toHaveFocus()
    )
  })

  it('filters by status and says when nothing matches', async () => {
    await card('scene', 'idea')
    await api.manuscript.update(await card('scene', 'done'), { readiness: 'written' })
    const user = await open('scenes')
    const filter = screen.getByRole('combobox', { name: sc.filter })
    await user.selectOptions(filter, sc.readiness.written)
    expect(within(screen.getByRole('list', { name: p.results })).getByRole('button')).toHaveTextContent('done')
    await user.selectOptions(filter, sc.readiness.ready)
    expect(screen.getByText(p.noResults)).toBeInTheDocument()
  })

  it('asks before deleting a card with notes only', async () => {
    await card('scene', 'notes')
    await seed('scene', 'S')
    const user = await open('scenes')
    await user.click(button(fill(sc.delete, { number: 2 })))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(points()).toEqual(['notes']))
    await user.click(button(fill(sc.delete, { number: 1 })))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: sc.deleteConfirm }))
    expect(await screen.findByText(sc.empty)).toBeInTheDocument()
  })

  it('shows a failed move', async () => {
    await card('scene', 'a')
    await card('scene', 'b')
    const user = await open('scenes')
    api.manuscript.move.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    await user.click(button(fill(sc.moveDown, { number: 1 })))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    expect(points()).toEqual(['a', 'b'])
  })
})

describe('the events views', () => {
  const handle = (number: number) => button(fill(ev.boardMove, { number }))
  const place = async (id: string) => {
    const item = await stored(id)
    return [item.boardX, item.boardY]
  }

  it('draws an arrow from each event to the next on the board', async () => {
    await card('event', 'a')
    await card('event', 'b')
    await card('event', 'c')
    const user = await open('events')
    const lines = () => document.querySelectorAll('.event-arrows path.event-arrow')
    expect(lines()).toHaveLength(0)
    await user.click(screen.getByRole('radio', { name: ev.board }))
    expect(lines()).toHaveLength(2)
    for (const line of lines()) expect(line.getAttribute('marker-end')).toMatch(/^url\(#/)
    expect(document.querySelector('.event-arrows')).toHaveAttribute('aria-hidden', 'true')
  })

  it('adds event cards holding a title, points and a colour only', async () => {
    const user = await open('events')
    await user.click(button(ev.add))
    await waitFor(() => expect(point(ev, 1)).toHaveFocus())
    await user.keyboard('The flood')
    const inside = within(sheet(ev, 1))
    await user.type(inside.getByRole('textbox', { name: fill(ev.headingOf, { number: 1 }) }), 'Spring')
    await user.selectOptions(
      inside.getByRole('combobox', { name: fill(ev.colourOf, { number: 1 }) }),
      p.colours.blue
    )
    expect(inside.getAllByRole('combobox')).toHaveLength(1)
    expect(inside.getAllByRole('textbox')).toHaveLength(2)
    await act(() => flushPendingEdits())
    expect((await list())[0]).toMatchObject({
      typeKey: 'event',
      synopsis: 'The flood',
      heading: 'Spring',
      colour: 'blue'
    })
  })

  it('shows a new event even while searching', async () => {
    await card('event', 'old')
    const user = await open('events')
    const search = screen.getByRole('searchbox', { name: ev.search })
    await user.type(search, 'zzz')
    await user.click(button(ev.add))
    expect(search).toHaveValue('')
    await waitFor(() => expect(point(ev, 2)).toHaveFocus())
  })

  it('reorders the sequence by buttons and by dragging', async () => {
    await card('event', 'a')
    await card('event', 'b')
    const user = await open('events')
    await user.click(button(fill(ev.moveDown, { number: 1 })))
    await waitFor(() => expect(points()).toEqual(['b', 'a']))
    drag(sheet(ev, 2), sheet(ev, 1), 10)
    await waitFor(() => expect(points()).toEqual(['a', 'b']))
  })

  it('carries a copy of the card and shows where it will land before saving', async () => {
    await card('event', 'a')
    await card('event', 'b')
    await open('events')
    lift(sheet(ev, 2))
    expect(carried()).toBeNull()
    over(sheet(ev, 1), 10)
    expect(carried()).toHaveTextContent(fill(ev.card, { number: 2 }))
    expect(carried()).toHaveAttribute('aria-hidden', 'true')
    expect(points()).toEqual(['b', 'a'])
    expect(sheet(ev, 1)).toHaveAttribute('data-lifted', 'true')
    expect(api.manuscript.move).not.toHaveBeenCalled()
    release()
    expect(carried()).toBeNull()
    await waitFor(() => expect(api.manuscript.move).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(sheet(ev, 1)).not.toHaveAttribute('data-lifted'))
    expect(points()).toEqual(['b', 'a'])
  })

  it('puts everything back on Escape and ignores a small wobble', async () => {
    await card('event', 'a')
    await card('event', 'b')
    await open('events')
    lift(sheet(ev, 2))
    over(sheet(ev, 1), 10)
    escape()
    expect(carried()).toBeNull()
    expect(points()).toEqual(['a', 'b'])
    release()
    send(sheet(ev, 2), 'pointerdown', 50, 50)
    send(window, 'pointermove', 52, 52)
    expect(carried()).toBeNull()
    send(window, 'pointerup', 52, 52)
    expect(api.manuscript.move).not.toHaveBeenCalled()
  })

  it('uses the release point even while the cards are still sliding', async () => {
    await card('event', 'a')
    await card('event', 'b')
    await open('events')
    let sliding: { finish(): void }[] = [{ finish: () => (sliding = []) }]
    Object.defineProperty(Element.prototype, 'getAnimations', {
      configurable: true,
      value: () => sliding
    })
    try {
      lift(sheet(ev, 2))
      over(sheet(ev, 1), 10)
      expect(points()).toEqual(['a', 'b'])
      release()
      await waitFor(() => expect(api.manuscript.move).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(points()).toEqual(['b', 'a']))
    } finally {
      Reflect.deleteProperty(Element.prototype, 'getAnimations')
    }
  })

  it('returns the card if the move cannot be saved', async () => {
    await card('event', 'a')
    await card('event', 'b')
    await open('events')
    api.manuscript.move.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    drag(sheet(ev, 2), sheet(ev, 1), 10)
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    await waitFor(() => expect(points()).toEqual(['a', 'b']))
  })

  it('remembers the free board and keeps places apart from the sequence', async () => {
    const first = await card('event', 'a')
    await card('event', 'b')
    const user = await open('events')
    await user.click(screen.getByRole('radio', { name: ev.board }))
    expect(localStorage.getItem('scenario.events')).toBe('board')
    const spots = () => [1, 2].map((number) => sheet(ev, number).getAttribute('style'))
    expect(spots()[0]).not.toBe(spots()[1])
    handle(1).focus()
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}')
    await waitFor(async () => expect(await place(first)).toEqual([40, 20]))
    expect(points()).toEqual(['a', 'b'])
  })

  it('drags a card across the board and follows right to left writing', async () => {
    const first = await card('event', 'a')
    await api.manuscript.update(first, { boardX: 100, boardY: 100 })
    localStorage.setItem('scenario.events', 'board')
    applyLanguage('ar')
    openWorkspace(api, '/project/p1/plot/events')
    await waitFor(() => expect(document.querySelector('.board-handle')).not.toBeNull())
    const grip = document.querySelector('.board-handle') as HTMLElement
    const send = (type: string, x: number, y: number) =>
      fireEvent(grip, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }))
    send('pointerdown', 500, 500)
    send('pointermove', 450, 530)
    send('pointerup', 450, 530)
    await waitFor(async () => expect(await place(first)).toEqual([150, 130]))
  })

  it('keeps board places in step with larger type', async () => {
    const first = await card('event', 'a')
    await api.manuscript.update(first, { boardX: 320, boardY: 160 })
    localStorage.setItem('scenario.events', 'board')
    document.documentElement.style.fontSize = '20px'
    await open('events')
    expect(sheet(ev, 1).style.getPropertyValue('--card-x')).toBe('20rem')
    expect(sheet(ev, 1).style.getPropertyValue('--card-y')).toBe('10rem')
    const label = within(sheet(ev, 1)).getByText(fill(ev.card, { number: 1 }))
    send(label, 'pointerdown', 500, 500)
    send(label, 'pointermove', 600, 550)
    send(label, 'pointerup', 600, 550)
    await waitFor(async () => expect(await place(first)).toEqual([400, 200]))
  })

  it('drags a board card by its body but not by its fields', async () => {
    const first = await card('event', 'a')
    await api.manuscript.update(first, { boardX: 100, boardY: 100 })
    localStorage.setItem('scenario.events', 'board')
    await open('events')
    const pull = (from: Element) => {
      send(from, 'pointerdown', 500, 500)
      send(from, 'pointermove', 560, 500)
      const during = sheet(ev, 1).getAttribute('data-carried')
      send(from, 'pointerup', 560, 500)
      return during
    }
    expect(pull(point(ev, 1))).toBeNull()
    await act(async () => {})
    expect(await place(first)).toEqual([100, 100])
    expect(pull(within(sheet(ev, 1)).getByText(fill(ev.card, { number: 1 })))).toBe('true')
    expect(sheet(ev, 1)).not.toHaveAttribute('data-carried')
    await waitFor(async () => expect(await place(first)).toEqual([160, 100]))
  })

  it('never takes a card off the board, and puts it back if saving fails', async () => {
    const first = await card('event', 'a')
    localStorage.setItem('scenario.events', 'board')
    const user = await open('events')
    handle(1).focus()
    await user.keyboard('{ArrowLeft}{ArrowUp}')
    await act(async () => {})
    expect(await place(first)).toEqual([0, 0])
    api.manuscript.update.mockRejectedValueOnce(new WriterError('internal', 'disk'))
    const before = sheet(ev, 1).getAttribute('style')
    await user.keyboard('{ArrowRight}')
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.internal)
    await waitFor(() => expect(sheet(ev, 1).getAttribute('style')).toBe(before))
  })
})
