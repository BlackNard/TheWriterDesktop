import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyLanguage } from '../../i18n'
import en from '../../i18n/en.json'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const g = en.goals
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{{${key}}}`, value), text)
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

describe('the goals page', () => {
  it('shows the streaks, the year and the chapters of a chosen day', async () => {
    Object.assign(api.library.state, { wordsToday: 1200, streak: 3, best: 9 })
    await api.library.setWriter({ dailyGoal: 800 })
    api.writing.history.mockResolvedValue({ year: 2026, days: [{ day: '2026-03-05', words: 800 }] })
    api.writing.edited.mockResolvedValue([
      { chapterId: 'c1', projectId: 'p1', novel: 'One', title: 'The storm' }
    ])
    await api.workspace.enableModule('p1', 'goals')
    const user = openWorkspace(api, '/project/p1/goals')
    expect(
      await screen.findByText(fill(g.streak, { number: '3' }), {}, { timeout: 5000 })
    ).toBeVisible()
    expect(screen.getByText(fill(g.best, { number: '9' }))).toBeVisible()
    const day = screen.getByLabelText(
      fill(g.day, { date: 'Mar 5, 2026', number: '800' })
    )
    expect(day).toHaveAttribute('data-level', '4')
    await user.click(day)
    expect(api.writing.edited).toHaveBeenCalledWith('2026-03-05')
    expect(await screen.findByRole('link', { name: 'The storm' })).toHaveAttribute(
      'href',
      '/project/p1/manuscript/c1'
    )
  })

  it('lists the sprints of the novel', async () => {
    const sprint = await api.sprints.start('p1', { minutes: 15, targetWords: 300 })
    await api.sprints.finish(sprint.id)
    await api.workspace.enableModule('p1', 'goals')
    openWorkspace(api, '/project/p1/goals')
    expect(await screen.findByText(/goal 300/)).toBeVisible()
  })
})
