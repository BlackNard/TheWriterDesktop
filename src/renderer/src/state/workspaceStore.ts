import type { LayoutTemplate, ModuleId, WorkspaceLayout } from '@shared/types'
import { addModule } from '@shared/workspace'
import { create } from 'zustand'
import { getApi } from '../api'
import { errorKey } from '../errors'
import { trackSave } from './flush'

type Change = (layout: WorkspaceLayout) => WorkspaceLayout
type Send = (projectId: string, confirmed: WorkspaceLayout) => Promise<WorkspaceLayout>

interface Edit {
  change: Change
}

interface Session {
  confirmed: WorkspaceLayout | null
  pending: Edit[]
  tail: Promise<unknown>
}

interface WorkspaceState {
  projectId: string | null
  layout: WorkspaceLayout | null
  failure: string | null
  templates: LayoutTemplate[]
  load(projectId: string): Promise<void>
  apply(change: Change): Promise<void>
  enableModule(id: ModuleId): Promise<void>
  loadTemplates(): Promise<void>
  saveTemplate(name: string): Promise<void>
  applyTemplate(id: string): Promise<void>
  deleteTemplate(id: string): Promise<void>
  reset(): void
}

const sessions = new Map<string, Session>()

function sessionFor(projectId: string): Session {
  const existing = sessions.get(projectId)
  if (existing) return existing
  const created: Session = { confirmed: null, pending: [], tail: Promise.resolve() }
  sessions.set(projectId, created)
  return created
}

function enqueue<T>(session: Session, task: () => Promise<T>): Promise<T> {
  const result = session.tail.then(task)
  session.tail = result.catch(() => undefined)
  return result
}

function preview(confirmed: WorkspaceLayout, pending: Edit[]): WorkspaceLayout {
  return pending.reduce((layout, edit) => {
    try {
      return edit.change(layout)
    } catch {
      return layout
    }
  }, confirmed)
}

export const useWorkspaceStore = create<WorkspaceState>()((set, get) => {
  function publish(projectId: string): void {
    const session = sessions.get(projectId)
    if (get().projectId !== projectId || !session?.confirmed) return
    set({ layout: preview(session.confirmed, session.pending) })
  }

  function current(): { projectId: string; session: Session } {
    const { projectId, layout } = get()
    if (!projectId || !layout) throw new Error('No workspace is loaded')
    return { projectId, session: sessionFor(projectId) }
  }

  async function edit(change: Change, send: Send): Promise<void> {
    const { projectId, session } = current()
    const pending: Edit = { change }
    if (session.pending.length === 0) set({ failure: null })
    session.pending.push(pending)
    publish(projectId)
    await trackSave(
      enqueue(session, async () => {
        try {
          session.confirmed = await send(projectId, session.confirmed!)
        } finally {
          session.pending.splice(session.pending.indexOf(pending), 1)
          publish(projectId)
        }
      })
    )
  }

  async function reporting(projectId: string | null, task: Promise<void>): Promise<void> {
    try {
      await task
    } catch (error) {
      if (get().projectId === projectId) set({ failure: errorKey(error) })
      throw error
    }
  }

  return {
    projectId: null,
    layout: null,
    failure: null,
    templates: [],
    async load(projectId) {
      const session = sessionFor(projectId)
      if (get().projectId !== projectId) set({ projectId, layout: null, failure: null })
      await enqueue(session, async () => {
        session.confirmed = await getApi().workspace.get(projectId)
        publish(projectId)
      })
    },
    apply(change) {
      return reporting(
        get().projectId,
        edit(change, (projectId, confirmed) =>
          getApi().workspace.save(projectId, change(confirmed))
        )
      )
    },
    enableModule(id) {
      return reporting(
        get().projectId,
        edit(
          (layout) => addModule(layout, id),
          (projectId) => getApi().workspace.enableModule(projectId, id)
        )
      )
    },
    async loadTemplates() {
      set({ templates: await getApi().workspace.listTemplates() })
    },
    async saveTemplate(name) {
      const { projectId, session } = current()
      const saved = await trackSave(
        enqueue(session, () => getApi().workspace.saveTemplate(projectId, name))
      )
      set((state) => ({ templates: [...state.templates, saved] }))
    },
    async applyTemplate(id) {
      const template = get().templates.find((candidate) => candidate.id === id)
      await edit(
        (layout) => (template ? structuredClone(template.layout) : layout),
        (projectId) => getApi().workspace.applyTemplate(projectId, id)
      )
    },
    async deleteTemplate(id) {
      await trackSave(getApi().workspace.deleteTemplate(id))
      set((state) => ({ templates: state.templates.filter((template) => template.id !== id) }))
    },
    reset() {
      sessions.clear()
      set({ projectId: null, layout: null, failure: null, templates: [] })
    }
  }
})
