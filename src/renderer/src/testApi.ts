import { getBlueprint } from '@shared/blueprints'
import { WriterError, type WriterApi } from '@shared/ipc'
import { BUILT_IN_TEMPLATES } from '@shared/templates'
import type { AppSettings, LayoutTemplate, Project, WorkspaceLayout } from '@shared/types'
import { addModule } from '@shared/workspace'
import { vi } from 'vitest'
import { fakeBoard } from './testBoard'
import { fakeBible, fakeConnections, fakeImages, fakeNotes } from './testBible'
import { fakeIdeas } from './testIdeas'
import { fakeLibrary } from './testLibrary'
import { fakePlot } from './testPlot'
import { fakeMusic } from './testMusic'
import { fakeManuscript } from './testManuscript'
import { fakeSnapshots } from './testSnapshots'
import { fakeSprints } from './testSprints'
import { fakeTasks } from './testTasks'

export function fakeProject(id: string, title: string, patch: Partial<Project> = {}): Project {
  return {
    id,
    title,
    blueprintId: 'novel',
    summary: '',
    language: 'en',
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    ...patch
  }
}

function fakeWorkspace(projects: Project[]) {
  const layouts = new Map<string, WorkspaceLayout>()
  let templates: LayoutTemplate[] = structuredClone(BUILT_IN_TEMPLATES)
  let created = 0
  const current = (projectId: string): WorkspaceLayout => {
    const project = projects.find((candidate) => candidate.id === projectId)
    if (!project) throw new WriterError('not_found', `Unknown project: ${projectId}`)
    return structuredClone(layouts.get(projectId) ?? getBlueprint(project.blueprintId).layout)
  }
  const store = (projectId: string, layout: WorkspaceLayout): WorkspaceLayout => {
    layouts.set(projectId, structuredClone(layout))
    return structuredClone(layout)
  }
  return {
    get: vi.fn<WriterApi['workspace']['get']>(async (projectId) => current(projectId)),
    save: vi.fn<WriterApi['workspace']['save']>(async (projectId, layout) =>
      store(projectId, layout)
    ),
    enableModule: vi.fn<WriterApi['workspace']['enableModule']>(async (projectId, moduleId) =>
      store(projectId, addModule(current(projectId), moduleId))
    ),
    listTemplates: vi.fn<WriterApi['workspace']['listTemplates']>(async () =>
      structuredClone(templates)
    ),
    saveTemplate: vi.fn<WriterApi['workspace']['saveTemplate']>(async (projectId, name) => {
      created += 1
      const template = { id: `user-${created}`, name, builtIn: false, layout: current(projectId) }
      templates = [...templates, template]
      return structuredClone(template)
    }),
    deleteTemplate: vi.fn<WriterApi['workspace']['deleteTemplate']>(async (id) => {
      templates = templates.filter((template) => template.id !== id)
    }),
    applyTemplate: vi.fn<WriterApi['workspace']['applyTemplate']>(async (projectId, id) => {
      const template = templates.find((candidate) => candidate.id === id)
      if (!template) throw new WriterError('not_found', `Unknown template: ${id}`)
      return store(projectId, template.layout)
    })
  }
}

function idleUpdate() {
  return {
    current: '1.0.0',
    status: 'idle' as const,
    version: null,
    percent: 0,
    problem: null
  }
}

export function fakeApi(projects: Project[] = []) {
  const ideas = fakeIdeas()
  let settings: AppSettings = { language: 'en', theme: 'system' }
  const list = vi.fn<WriterApi['projects']['list']>(async () => [...projects])
  const library = fakeLibrary(projects, () => list())
  const sprints = fakeSprints()
  const bible = fakeBible()
  const manuscript = fakeManuscript(library.state, sprints.wrote)
  return {
    library,
    writing: {
      today: vi.fn<WriterApi['writing']['today']>(async () => ({
        wordsToday: library.state.wordsToday,
        dailyGoal: (await library.writer()).dailyGoal
      })),
      history: vi.fn<WriterApi['writing']['history']>(async (year) => ({ year, days: [] })),
      edited: vi.fn<WriterApi['writing']['edited']>(async () => [])
    },
    ideas,
    board: fakeBoard(() => ideas.list()),
    projects: {
      list,
      get: vi.fn<WriterApi['projects']['get']>(async (id) => {
        const found = projects.find((project) => project.id === id)
        if (!found) throw new WriterError('not_found', `Unknown project: ${id}`)
        return found
      }),
      create: vi.fn<WriterApi['projects']['create']>(async ({ title, blueprintId }) =>
        fakeProject('new-id', title, { blueprintId })
      ),
      rename: vi.fn<WriterApi['projects']['rename']>(async (id, title) => fakeProject(id, title)),
      delete: vi.fn<WriterApi['projects']['delete']>(async (id) => {
        const at = projects.findIndex((project) => project.id === id)
        if (at >= 0) projects.splice(at, 1)
      })
    },
    workspace: fakeWorkspace(projects),
    settings: {
      get: vi.fn<WriterApi['settings']['get']>(async () => settings),
      set: vi.fn<WriterApi['settings']['set']>(async (patch) => {
        settings = { ...settings, ...patch }
        return settings
      })
    },
    backups: {
      runNow: vi.fn<WriterApi['backups']['runNow']>(async () => ({ ok: true, file: 'backup.db' })),
      list: vi.fn<WriterApi['backups']['list']>(async () => []),
      openFolder: vi.fn<WriterApi['backups']['openFolder']>(async () => {})
    },
    startup: { warnings: vi.fn<WriterApi['startup']['warnings']>(async () => []) },
    updates: {
      state: vi.fn<WriterApi['updates']['state']>(async () => idleUpdate()),
      check: vi.fn<WriterApi['updates']['check']>(async () => idleUpdate()),
      download: vi.fn<WriterApi['updates']['download']>(async () => idleUpdate()),
      install: vi.fn<WriterApi['updates']['install']>(async () => idleUpdate())
    },
    manuscript,
    snapshots: fakeSnapshots(manuscript),
    exports: {
      book: vi.fn<WriterApi['exports']['book']>(async () => ({ saved: true, pages: 0 })),
      save: vi.fn<WriterApi['exports']['save']>(async () => ({ saved: true })),
      load: vi.fn<WriterApi['exports']['load']>(async () => ({ projectId: null }))
    },
    tasks: fakeTasks(),
    music: fakeMusic(),
    vault: {
      scan: vi.fn<WriterApi['vault']['scan']>(async () => null),
      apply: vi.fn<WriterApi['vault']['apply']>(async () => ({
        added: 0,
        updated: 0,
        kept: 0,
        unchanged: 0
      }))
    },
    plot: fakePlot(),
    sprints,
    bible,
    images: fakeImages(),
    notes: fakeNotes(bible),
    connections: fakeConnections(bible)
  } satisfies WriterApi
}
