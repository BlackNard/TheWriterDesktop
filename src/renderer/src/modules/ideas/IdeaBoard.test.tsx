import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import ar from '../../i18n/ar.json'
import { resetSaves } from '../../state/autosave'
import { useIdeasStore } from '../../state/ideasStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'
import { DECKS } from './PromptDeck'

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

describe('the idea board', () => {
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

describe('the prompt deck', () => {
  it('keeps a drawn prompt as an idea of the novel', async () => {
    const user = openWorkspace(api, '/project/p1/ideas')
    await user.click(await screen.findByRole('button', { name: en.deck.tab }))
    await user.click(screen.getAllByRole('button', { name: en.deck.keep })[0])
    await waitFor(() => expect(api.ideas.stored()).toHaveLength(3))
    expect(Object.values(en.deck.writing)).toContain(api.ideas.stored()[0].text)
  })

  it('has every card in both languages', () => {
    for (const deck of ['writing', 'whatIf'] as const) {
      expect(Object.keys(en.deck[deck])).toHaveLength(DECKS[deck])
      expect(Object.keys(ar.deck[deck])).toHaveLength(DECKS[deck])
    }
  })
})
