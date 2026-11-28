import type { WriterApi } from '@shared/ipc'
import type { AppSettings, Project } from '@shared/types'
import { vi } from 'vitest'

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

function unused() {
  return vi.fn(async (): Promise<never> => {
    throw new Error('unused')
  })
}

export function fakeApi(projects: Project[] = []) {
  let settings: AppSettings = { language: 'en', theme: 'system' }
  return {
    projects: {
      list: vi.fn<WriterApi['projects']['list']>(async () => [...projects]),
      get: unused(),
      create: vi.fn<WriterApi['projects']['create']>(async ({ title, blueprintId }) =>
        fakeProject('new-id', title, { blueprintId })
      ),
      rename: vi.fn<WriterApi['projects']['rename']>(async (id, title) => fakeProject(id, title)),
      delete: vi.fn<WriterApi['projects']['delete']>(async () => {})
    },
    workspace: {
      get: unused(),
      save: unused(),
      enableModule: unused(),
      listTemplates: unused(),
      saveTemplate: unused(),
      deleteTemplate: unused(),
      applyTemplate: unused()
    },
    settings: {
      get: vi.fn<WriterApi['settings']['get']>(async () => settings),
      set: vi.fn<WriterApi['settings']['set']>(async (patch) => {
        settings = { ...settings, ...patch }
        return settings
      })
    },
    backups: { runNow: unused(), list: unused(), openFolder: unused() },
    startup: { warnings: unused() }
  } satisfies WriterApi
}
