import { WriterError } from '@shared/ipc'
import type { DocNode, ManuscriptDocument, Novel } from '@shared/types'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../../api'
import { i18n } from '../../i18n'
import en from '../../i18n/en.json'
import { queueSave, resetSaves } from '../../state/autosave'
import { useLibraryStore } from '../../state/libraryStore'
import { useProjectsStore } from '../../state/projectsStore'
import { fakeApi, fakeProject } from '../../testApi'
import { LibraryScreen } from '../LibraryScreen'

const older = fakeProject('a', 'The Long Road', { updatedAt: '2026-11-10T10:00:00.000Z' })
const newer = fakeProject('b', 'Salt and Lantern', { updatedAt: '2026-11-19T10:00:00.000Z' })
const bare = fakeProject('c', 'Not begun', { updatedAt: '2026-11-20T10:00:00.000Z' })

const chapter = (id: string, title: string, number: number): Partial<Novel> => ({
  continueAt: { id, title, number }
})

const text = (...lines: string[]): DocNode => ({
  type: 'doc',
  content: lines.map((line) => ({
    type: 'paragraph',
    content: line ? [{ type: 'text', text: line }] : []
  }))
})

type Fake = ReturnType<typeof fakeApi>

beforeEach(() => {
  useProjectsStore.setState({ projects: [], loaded: false })
  useLibraryStore.setState({ overview: null })
})

afterEach(() => resetSaves())

function holds(fake: Fake, bodies: Record<string, DocNode | null>) {
  fake.manuscript.get.mockImplementation(
    async (id) => ({ id, body: bodies[id] ?? null }) as ManuscriptDocument
  )
}

function Path() {
  const location = useLocation()
  return (
    <span data-testid="path">
      {location.pathname} {JSON.stringify(location.state)}
    </span>
  )
}

function open(prepare: (fake: Fake) => void) {
  const api = fakeApi([older, newer, bare])
  prepare(api)
  setApi(api)
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<LibraryScreen />} />
          <Route path="/project/:projectId/:moduleId/:itemId" element={<p>a chapter</p>} />
        </Routes>
        <Path />
      </MemoryRouter>
    </I18nextProvider>
  )
  return { api, user }
}

function both(fake: Fake) {
  fake.library.describe('a', chapter('a1', 'The ferry', 2))
  fake.library.describe('b', chapter('b4', 'Low water', 4))
}

const panel = (title: string) => screen.findByRole('region', { name: title })
const excerpt = (region: HTMLElement) => region.querySelector('.resume-excerpt')

describe('continue writing panel', () => {
  it('offers the most recently edited novel that has a chapter, with its last lines', async () => {
    const { user } = open((fake) => {
      both(fake)
      holds(fake, { b4: text('First of all.', 'The tide turned.', '', 'Nobody saw the lamp.') })
    })
    const region = await panel('Salt and Lantern')
    expect(region).toHaveTextContent('Continue: 4. Low water')
    await waitFor(() => expect(excerpt(region)).not.toBeNull())
    expect(excerpt(region)?.textContent).toBe('The tide turned.\nNobody saw the lamp.')
    await user.click(within(region).getByRole('link', { name: en.library.resume }))
    expect(screen.getByTestId('path')).toHaveTextContent(
      '/project/b/manuscript/b4 {"write":true}'
    )
  })

  it('shows the end of a long paragraph, cut between words', async () => {
    const long = `Opening words. ${'and then more '.repeat(60)}until the very end.`
    open((fake) => {
      both(fake)
      holds(fake, { b4: text(long) })
    })
    const region = await panel('Salt and Lantern')
    await waitFor(() => expect(excerpt(region)).not.toBeNull())
    const shown = excerpt(region)!.textContent!
    expect(shown.startsWith('…')).toBe(true)
    expect(shown.endsWith('until the very end.')).toBe(true)
    expect(shown.length).toBeLessThanOrEqual(221)
    expect(long).toContain(` ${shown.slice(1)}`)
  })

  it('shows no lines for an empty chapter', async () => {
    const { api } = open((fake) => {
      both(fake)
      holds(fake, { b4: text('') })
    })
    const region = await panel('Salt and Lantern')
    await waitFor(() => expect(api.manuscript.get).toHaveBeenCalledWith('b4'))
    expect(excerpt(region)).toBeNull()
    expect(within(region).getByRole('link', { name: en.library.resume })).toBeVisible()
  })

  it('keeps the way back to the text when the chapter cannot be read', async () => {
    const { api } = open((fake) => {
      both(fake)
      fake.manuscript.get.mockRejectedValue(new WriterError('internal', 'SQLITE secret'))
    })
    const region = await panel('Salt and Lantern')
    await waitFor(() => expect(api.manuscript.get).toHaveBeenCalled())
    expect(excerpt(region)).toBeNull()
    expect(within(region).getByRole('link', { name: en.library.resume })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('SQLITE')
  })

  it('shows words that are still waiting to be saved', async () => {
    queueSave('body:b4', { toJSON: () => text('The newest ending.') }, () =>
      Promise.reject(new WriterError('internal', 'disk'))
    )
    open((fake) => {
      both(fake)
      holds(fake, { b4: text('An older ending.') })
    })
    expect(await screen.findByText('The newest ending.')).toBeVisible()
    expect(screen.queryByText('An older ending.')).not.toBeInTheDocument()
  })

  it('is absent while no novel has a chapter', async () => {
    const { api } = open(() => undefined)
    expect(await screen.findByText('Not begun')).toBeVisible()
    expect(screen.queryByRole('link', { name: en.library.resume })).not.toBeInTheDocument()
    expect(api.manuscript.get).not.toHaveBeenCalled()
  })

  it('never shows the lines of one chapter under another novel', async () => {
    const { user } = open((fake) => {
      both(fake)
      fake.manuscript.get.mockImplementation((id) =>
        id === 'b4'
          ? Promise.resolve({ id, body: text('Nobody saw the lamp.') } as ManuscriptDocument)
          : new Promise<ManuscriptDocument>(() => undefined)
      )
    })
    expect(await screen.findByText('Nobody saw the lamp.')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: en.library.delete.replace('{{title}}', newer.title) })
    )
    await user.click(screen.getByRole('button', { name: en.deleteProject.confirm }))
    const region = await panel('The Long Road')
    expect(excerpt(region)).toBeNull()
    expect(screen.queryByText('Nobody saw the lamp.')).not.toBeInTheDocument()
  })
})
