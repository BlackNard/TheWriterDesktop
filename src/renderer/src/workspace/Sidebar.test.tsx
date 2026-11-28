import type { WorkspaceLayout } from '@shared/types'
import { assignGroup, createGroup, createLayout, renameModule, setHidden } from '@shared/workspace'
import { render, screen, within } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { applyLanguage, i18n } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { Sidebar } from './Sidebar'

afterEach(() => {
  applyLanguage('en')
})

const base = createLayout(['manuscript', 'notes', 'search', 'dashboard'])

function show(layout: WorkspaceLayout, path = '/project/p1/manuscript') {
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Sidebar projectId="p1" layout={layout} />
      </MemoryRouter>
    </I18nextProvider>
  )
}

const linkNames = () => screen.queryAllByRole('link').map((link) => link.textContent)

describe('Sidebar', () => {
  it('renders one link per visible module in layout order', () => {
    show(base)
    expect(linkNames()).toEqual([
      en.module.manuscript.title,
      en.module.notes.title,
      en.module.search.title,
      en.module.dashboard.title
    ])
    expect(screen.getByRole('link', { name: en.module.notes.title })).toHaveAttribute(
      'href',
      '/project/p1/notes'
    )
  })

  it('leaves hidden modules out', () => {
    show(setHidden(base, 'notes', true))
    expect(screen.queryByRole('link', { name: en.module.notes.title })).not.toBeInTheDocument()
    expect(linkNames()).toHaveLength(3)
  })

  it('shows a label override instead of the module title', () => {
    show(renameModule(base, 'notes', 'Ideas'))
    expect(screen.getByRole('link', { name: 'Ideas' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.module.notes.title })).not.toBeInTheDocument()
  })

  it('translates titles but keeps overrides as typed', () => {
    applyLanguage('ar')
    show(renameModule(base, 'notes', 'Ideas'))
    expect(screen.getByRole('link', { name: ar.module.manuscript.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ideas' })).toBeInTheDocument()
  })

  it('shows grouped modules under their heading, ordered by first appearance', () => {
    let layout = createGroup(base, 'Reference', () => 'g-ref').layout
    layout = createGroup(layout, 'Writing', () => 'g-write').layout
    layout = createGroup(layout, 'Unused', () => 'g-unused').layout
    layout = assignGroup(layout, 'manuscript', 'g-write')
    layout = assignGroup(layout, 'notes', 'g-ref')
    layout = assignGroup(layout, 'search', 'g-write')
    show(layout)
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Writing',
      'Reference'
    ])
    const writing = screen.getByRole('list', { name: 'Writing' })
    expect(within(writing).getAllByRole('link').map((link) => link.textContent)).toEqual([
      en.module.manuscript.title,
      en.module.search.title
    ])
    const reference = screen.getByRole('list', { name: 'Reference' })
    expect(within(reference).getByRole('link')).toHaveTextContent(en.module.notes.title)
  })

  it('marks the active module as the current page', () => {
    show(base, '/project/p1/notes')
    expect(screen.getByRole('link', { name: en.module.notes.title })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.getByRole('link', { name: en.module.manuscript.title })).not.toHaveAttribute(
      'aria-current'
    )
  })
})
