import type { BlueprintId, Project } from '@shared/types'
import { create } from 'zustand'
import { getApi } from '../api'
import { trackSave } from './flush'
import { useSprintStore } from './sprintStore'

interface ProjectsState {
  projects: Project[]
  loaded: boolean
  load(): Promise<void>
  create(title: string, blueprintId: BlueprintId): Promise<Project>
  rename(id: string, title: string): Promise<void>
  remove(id: string): Promise<void>
}

export const useProjectsStore = create<ProjectsState>()((set) => ({
  projects: [],
  loaded: false,
  async load() {
    const projects = await getApi().projects.list()
    set({ projects, loaded: true })
  },
  async create(title, blueprintId) {
    const created = await trackSave(getApi().projects.create({ title, blueprintId }))
    set((state) => ({ projects: [created, ...state.projects] }))
    return created
  },
  async rename(id, title) {
    const renamed = await trackSave(getApi().projects.rename(id, title))
    set((state) => ({
      projects: state.projects.map((project) => (project.id === id ? renamed : project))
    }))
  },
  async remove(id) {
    await trackSave(getApi().projects.delete(id))
    set((state) => ({ projects: state.projects.filter((project) => project.id !== id) }))
    void useSprintStore.getState().load()
  }
}))
