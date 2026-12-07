import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { flushPendingEdits } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const p = en.plot
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, value), text)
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

async function scene(synopsis: string) {
  const { id } = await api.manuscript.create('p1', { typeKey: 'scene', parentId: null, title: 'S' })
  await api.manuscript.update(id, { synopsis })
  return id
}

const board = () => api.plot.get('p1')
const sceneName = (number: string, about: string) => fill(p.sceneNamed, { number, about })
const open = (view: string) => openWorkspace(api, `/project/p1/plot/${view}`)

describe('the structure planner', () => {
  it('adds a template, renames a beat and links a scene to it', async () => {
    const id = await scene('The storm')
    const user = open('structure')
    await user.click(await screen.findByRole('button', { name: p.addBeats }))
    const first = p.template.three.setup
    await user.selectOptions(
      await screen.findByRole('combobox', { name: fill(p.link, { name: first }) }),
      id
    )
    await waitFor(async () => expect((await board()).beats[0].itemIds).toEqual([id]))
    expect((await board()).beats).toHaveLength(7)

    const name = screen.getByRole('textbox', { name: fill(p.beatName, { name: first }) })
    await user.clear(name)
    await user.type(name, 'Opening')
    await flushPendingEdits()
    expect((await board()).beats[0].title).toBe('Opening')

    await user.click(
      await screen.findByRole('button', {
        name: fill(p.unlink, { name: sceneName('1', 'The storm'), beat: 'Opening' })
      })
    )
    await waitFor(async () => expect((await board()).beats[0].itemIds).toEqual([]))
  })
})

describe('plot threads', () => {
  it('adds a thread, ticks scenes and shows only its scenes in order', async () => {
    await scene('One')
    const second = await scene('Two')
    const user = open('threads')
    await user.type(await screen.findByRole('textbox', { name: p.newThread }), 'Love{Enter}')
    await user.click(
      await screen.findByRole('checkbox', {
        name: fill(p.inThread, { scene: sceneName('2', 'Two'), thread: 'Love' })
      })
    )
    await waitFor(async () => expect((await board()).threads[0].itemIds).toEqual([second]))
    await user.selectOptions(screen.getByRole('combobox', { name: p.show }), 'Love')
    const rows = within(screen.getByRole('table')).getAllByRole('rowheader')
    expect(rows.map((row) => row.textContent)).toEqual([sceneName('2', 'Two')])
  })
})

describe('the story timeline', () => {
  it('places scenes in story order with a story time, apart from reading order', async () => {
    const first = await scene('One')
    const second = await scene('Two')
    const user = open('timeline')
    await user.click(await screen.findByRole('button', { name: p.placeAll }))
    await user.click(
      await screen.findByRole('button', { name: fill(p.earlier, { name: sceneName('2', 'Two') }) })
    )
    await waitFor(async () =>
      expect((await board()).story.map((place) => place.itemId)).toEqual([second, first])
    )
    await user.type(
      screen.getByRole('textbox', { name: fill(p.storyTime, { name: sceneName('2', 'Two') }) }),
      'Spring'
    )
    await flushPendingEdits()
    expect((await board()).story[0].moment).toBe('Spring')
    expect((await api.manuscript.list('p1')).map((item) => item.id)).toEqual([first, second])
  })
})
