import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useIdeasStore } from '../../state/ideasStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const b = en.board
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, value), text)
const FIRST = '11111111-1111-4111-8111-111111111111'
const SECOND = '22222222-2222-4222-8222-222222222222'
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  api.ideas.put(FIRST, 'p1', 'Lighthouse')
  api.ideas.put(SECOND, 'p1', 'Storm')
  localStorage.clear()
})

afterEach(() => {
  resetSaves()
  useIdeasStore.setState({ ideas: null })
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function openBoard() {
  const user = openWorkspace(api, '/project/p1/ideas')
  await user.click(await screen.findByRole('button', { name: b.title }))
  await screen.findByRole('button', { name: fill(b.move, { name: 'Lighthouse' }) })
  return user
}

const card = async (id: string) =>
  (await api.board.get('p1')).cards.find((candidate) => candidate.id === id)!

function point(target: Element, type: string, x: number, y: number) {
  act(() => {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
    )
  })
}

describe('the idea board', () => {
  it('drags a card by its body and keeps a plain click for opening it', async () => {
    await openBoard()
    const body = screen.getByRole('button', { name: 'Lighthouse' })
    point(body, 'pointerdown', 100, 100)
    point(body, 'pointermove', 102, 101)
    point(body, 'pointerup', 102, 101)
    expect(api.board.place).not.toHaveBeenCalled()
    point(body, 'pointerdown', 100, 100)
    point(body, 'pointermove', 180, 150)
    point(body, 'pointerup', 180, 150)
    fireEvent.click(body)
    await waitFor(async () => expect(await card(FIRST)).toMatchObject({ x: 120, y: 90 }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the group outline around a card while it is dragged', async () => {
    const user = await openBoard()
    const name = { name: 'Lighthouse' }
    await user.type(screen.getByRole('textbox', { name: fill(b.groupOf, name) }), 'Sea{Enter}')
    const outline = () => document.querySelector('.board-group')!
    await waitFor(() => expect(outline()).not.toBeNull())
    const start = Number(outline().getAttribute('x'))
    const body = screen.getByRole('button', { name: 'Lighthouse' })
    point(body, 'pointerdown', 100, 100)
    point(body, 'pointermove', 400, 100)
    await waitFor(() => expect(Number(outline().getAttribute('x'))).toBeCloseTo(start + 300, 0))
    expect(api.board.place).toHaveBeenCalledTimes(1)
    point(body, 'pointerup', 400, 100)
  })

  it('pans when the empty board is dragged', async () => {
    await openBoard()
    const view = document.querySelector<HTMLElement>('.board-scroll')!
    const at = { left: 100, top: 50 }
    for (const side of ['Left', 'Top'] as const) {
      const key = side.toLowerCase() as 'left' | 'top'
      Object.defineProperty(view, `scroll${side}`, {
        configurable: true,
        get: () => at[key],
        set: (value: number) => {
          at[key] = value
        }
      })
    }
    const ground = view.querySelector('svg')!
    point(ground, 'pointerdown', 300, 300)
    point(ground, 'pointermove', 260, 310)
    expect(at).toEqual({ left: 140, top: 40 })
    point(ground, 'pointerup', 260, 310)
    point(ground, 'pointermove', 100, 100)
    expect(at).toEqual({ left: 140, top: 40 })
    expect(api.board.place).not.toHaveBeenCalled()
  })

  it('takes the whole width in the board view only', async () => {
    const user = await openBoard()
    const module = () => document.querySelector('.module.ideas')!
    expect(module()).toHaveClass('wide')
    await user.click(screen.getByRole('button', { name: b.list }))
    expect(module()).not.toHaveClass('wide')
  })

  it('moves a card with the arrow keys', async () => {
    await openBoard()
    const handle = screen.getByRole('button', { name: fill(b.move, { name: 'Lighthouse' }) })
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    await waitFor(async () => expect(await card(FIRST)).toMatchObject({ x: 60, y: 40 }))
  })

  it('colours, groups and connects cards', async () => {
    const user = await openBoard()
    const name = { name: 'Lighthouse' }
    await user.selectOptions(screen.getByRole('combobox', { name: fill(b.colourOf, name) }), 'blue')
    await user.type(screen.getByRole('textbox', { name: fill(b.groupOf, name) }), 'Sea{Enter}')
    await user.selectOptions(screen.getByRole('combobox', { name: fill(b.connect, name) }), SECOND)
    await waitFor(async () => expect((await api.board.get('p1')).links).toHaveLength(1))
    expect(await card(FIRST)).toMatchObject({ colour: 'blue', group: 'Sea' })
    await user.click(
      screen.getByRole('button', {
        name: fill(b.disconnect, { name: 'Lighthouse', other: 'Storm' })
      })
    )
    await waitFor(async () => expect((await api.board.get('p1')).links).toEqual([]))
  })

  it('shows the whole idea as the card, with the tools grouped apart', async () => {
    api.ideas.put(FIRST, 'p1', 'A long idea about a lighthouse keeper who counts the ships')
    openWorkspace(api, '/project/p1/ideas')
    await userEvent.click(await screen.findByRole('button', { name: b.title }))
    const body = await screen.findByRole('button', {
      name: 'A long idea about a lighthouse keeper who counts the ships'
    })
    const article = body.closest('article')!
    const tools = article.querySelector<HTMLElement>('.board-tools')!
    expect(within(tools).getAllByRole('combobox')).toHaveLength(3)
    expect(within(article).getByRole('textbox').closest('.board-tools')).toBe(tools)
    expect(article.querySelector('[style]')).toBeNull()
  })

  it('shows a colour as an accent and a group as a chip outside the tools', async () => {
    const user = await openBoard()
    const name = { name: 'Lighthouse' }
    await user.selectOptions(screen.getByRole('combobox', { name: fill(b.colourOf, name) }), 'green')
    await user.type(screen.getByRole('textbox', { name: fill(b.groupOf, name) }), 'Sea{Enter}')
    await waitFor(() => {
      const input = screen.getByRole('textbox', { name: fill(b.groupOf, name) })
      expect(input.closest('.board-meta')).not.toBeNull()
      expect(input.closest('article')).toHaveAttribute('data-colour', 'green')
    })
  })

  it('turns an idea into a chapter and offers to open it', async () => {
    const user = await openBoard()
    await user.selectOptions(
      screen.getByRole('combobox', { name: fill(b.turn, { name: 'Lighthouse' }) }),
      'chapter'
    )
    expect(await screen.findByRole('link', { name: b.open.chapter })).toHaveAttribute(
      'href',
      `/project/p1/manuscript/made-${FIRST}`
    )
  })
})

describe('the views of the ideas page', () => {
  it('offers the list and the board only', async () => {
    openWorkspace(api, '/project/p1/ideas')
    const views = await screen.findByRole('navigation', { name: en.board.views })
    expect(
      within(views)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual([en.board.list, en.board.title])
  })
})
