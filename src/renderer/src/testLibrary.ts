import { WriterError, type WriterApi } from '@shared/ipc'
import type { LibraryOverview, Novel, Project, Writer } from '@shared/types'
import { vi } from 'vitest'

export function fakeLibrary(projects: Project[], list: () => Promise<Project[]>) {
  const changes = new Map<string, Partial<Novel>>()
  let writer: Writer = { name: '', dailyGoal: 0, photo: null }
  const state = {
    today: '2026-11-20',
    wordsToday: 0,
    streak: 0,
    best: 0
  }
  const novel = (project: Project): Novel => ({
    genre: '',
    period: '',
    targetWords: 0,
    deadline: '',
    words: 0,
    chapters: 0,
    continueAt: null,
    cover: null,
    ...project,
    ...changes.get(project.id)
  })
  const change = (id: string, patch: Partial<Novel>): Novel => {
    const project = projects.find((candidate) => candidate.id === id)
    if (!project) throw new WriterError('not_found', `Unknown project: ${id}`)
    changes.set(id, { ...changes.get(id), ...patch })
    return novel(project)
  }
  return {
    state,
    describe: (id: string, patch: Partial<Novel>) => void changes.set(id, patch),
    greet: (next: Partial<Writer>) => void (writer = { ...writer, ...next }),
    writer: vi.fn<WriterApi['library']['writer']>(async () => writer),
    setPhoto: vi.fn<WriterApi['library']['setPhoto']>(
      async (bytes) =>
        (writer = { ...writer, photo: bytes ? 'data:image/png;base64,AA==' : null })
    ),
    overview: vi.fn<WriterApi['library']['overview']>(
      async (): Promise<LibraryOverview> => ({
        ...state,
        writer,
        novels: (await list()).map(novel)
      })
    ),
    update: vi.fn<WriterApi['library']['update']>(async (id, patch) => change(id, patch)),
    setCover: vi.fn<WriterApi['library']['setCover']>(async (id, bytes) =>
      change(id, { cover: bytes ? 'data:image/png;base64,AA==' : null })
    ),
    setWriter: vi.fn<WriterApi['library']['setWriter']>(
      async (patch) => (writer = { ...writer, ...patch })
    )
  }
}
