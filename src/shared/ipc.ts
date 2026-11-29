import type {
  AppSettings,
  BackupInfo,
  BackupResult,
  BlueprintId,
  LayoutTemplate,
  ModuleId,
  Project,
  WorkspaceLayout
} from './types'

export type IpcErrorCode = 'validation' | 'not_found' | 'internal'

export type IpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: IpcErrorCode; message: string } }

export const INTERNAL_ERROR_MESSAGE = 'Something went wrong'

export class WriterError extends Error {
  constructor(
    readonly code: IpcErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'WriterError'
  }
}

export function unwrap<T>(result: IpcResult<T>): T {
  if (result.ok) return result.value
  throw new WriterError(result.error.code, result.error.message)
}

export const CHANNELS = {
  projectsList: 'projects:list',
  projectsGet: 'projects:get',
  projectsCreate: 'projects:create',
  projectsRename: 'projects:rename',
  projectsDelete: 'projects:delete',
  workspaceGet: 'workspace:get',
  workspaceSave: 'workspace:save',
  workspaceEnableModule: 'workspace:enableModule',
  workspaceListTemplates: 'workspace:listTemplates',
  workspaceSaveTemplate: 'workspace:saveTemplate',
  workspaceDeleteTemplate: 'workspace:deleteTemplate',
  workspaceApplyTemplate: 'workspace:applyTemplate',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  backupsRunNow: 'backups:runNow',
  backupsList: 'backups:list',
  backupsOpenFolder: 'backups:openFolder',
  startupWarnings: 'startup:warnings'
} as const

export type Channel = (typeof CHANNELS)[keyof typeof CHANNELS]

export const FLUSH_REQUEST = 'flush:request'
export const FLUSH_REPLY = 'flush:reply'

export interface LifecycleBridge {
  onFlushRequest(listener: (id: number) => void): () => void
  reportFlush(id: number, saved: boolean): void
}

export interface WriterApi {
  projects: {
    list(): Promise<Project[]>
    get(id: string): Promise<Project>
    create(input: { title: string; blueprintId: BlueprintId }): Promise<Project>
    rename(id: string, title: string): Promise<Project>
    delete(id: string): Promise<void>
  }
  workspace: {
    get(projectId: string): Promise<WorkspaceLayout>
    save(projectId: string, layout: WorkspaceLayout): Promise<WorkspaceLayout>
    enableModule(projectId: string, moduleId: ModuleId): Promise<WorkspaceLayout>
    listTemplates(): Promise<LayoutTemplate[]>
    saveTemplate(projectId: string, name: string): Promise<LayoutTemplate>
    deleteTemplate(id: string): Promise<void>
    applyTemplate(projectId: string, templateId: string): Promise<WorkspaceLayout>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  backups: {
    runNow(): Promise<BackupResult>
    list(): Promise<BackupInfo[]>
    openFolder(): Promise<void>
  }
  startup: {
    warnings(): Promise<string[]>
  }
}

export type Bridge<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => Promise<infer R>
    ? (...args: A) => Promise<IpcResult<R>>
    : Bridge<T[K]>
}

function unwrapping<A extends unknown[], R>(
  method: (...args: A) => Promise<IpcResult<R>>
): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return unwrap(await method(...args))
    } catch (error) {
      if (error instanceof WriterError) throw error
      throw new WriterError('internal', INTERNAL_ERROR_MESSAGE)
    }
  }
}

export function createApi(bridge: Bridge<WriterApi>): WriterApi {
  const { projects, workspace, settings, backups, startup } = bridge
  return {
    projects: {
      list: unwrapping(projects.list),
      get: unwrapping(projects.get),
      create: unwrapping(projects.create),
      rename: unwrapping(projects.rename),
      delete: unwrapping(projects.delete)
    },
    workspace: {
      get: unwrapping(workspace.get),
      save: unwrapping(workspace.save),
      enableModule: unwrapping(workspace.enableModule),
      listTemplates: unwrapping(workspace.listTemplates),
      saveTemplate: unwrapping(workspace.saveTemplate),
      deleteTemplate: unwrapping(workspace.deleteTemplate),
      applyTemplate: unwrapping(workspace.applyTemplate)
    },
    settings: {
      get: unwrapping(settings.get),
      set: unwrapping(settings.set)
    },
    backups: {
      runNow: unwrapping(backups.runNow),
      list: unwrapping(backups.list),
      openFolder: unwrapping(backups.openFolder)
    },
    startup: {
      warnings: unwrapping(startup.warnings)
    }
  }
}
