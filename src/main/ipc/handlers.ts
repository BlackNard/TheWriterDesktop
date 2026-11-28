import { CHANNELS, INTERNAL_ERROR_MESSAGE, type Channel, type IpcResult } from '@shared/ipc'
import type { AppSettings, BackupInfo, BackupResult } from '@shared/types'
import { isRecord, ValidationError } from '@shared/validation'
import type { SettingsRepo } from '../repos/settingsRepo'
import { NotFoundError } from '../services/errors'
import type { ProjectService } from '../services/projectService'
import type { WorkspaceService } from '../services/workspaceService'

export type IpcHandler = (...args: unknown[]) => Promise<IpcResult<unknown>>

export interface HandlerDeps {
  projects: ProjectService
  workspace: WorkspaceService
  settings: SettingsRepo
  backups: {
    runNow(): Promise<BackupResult>
    list(): BackupInfo[]
    openFolder(): Promise<void>
  }
  warnings: () => string[]
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new ValidationError(`${name} must be text`)
  return value
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ValidationError(`${name} must be an object`)
  return value
}

function toFailure(error: unknown): IpcResult<never> {
  if (error instanceof ValidationError || error instanceof NotFoundError) {
    return { ok: false, error: { code: error.code, message: error.message } }
  }
  return { ok: false, error: { code: 'internal', message: INTERNAL_ERROR_MESSAGE } }
}

function handler(run: (...args: unknown[]) => unknown): IpcHandler {
  return async (...args) => {
    try {
      return { ok: true, value: await run(...args) }
    } catch (error) {
      return toFailure(error)
    }
  }
}

export function buildHandlers(deps: HandlerDeps): Record<Channel, IpcHandler> {
  const { projects, workspace, settings, backups, warnings } = deps
  const projectId = (value: unknown) => requireText(value, 'Project id')
  const templateId = (value: unknown) => requireText(value, 'Template id')
  return {
    [CHANNELS.projectsList]: handler(() => projects.list()),
    [CHANNELS.projectsGet]: handler((id) => projects.get(projectId(id))),
    [CHANNELS.projectsCreate]: handler((input) => {
      const { title, blueprintId } = requireRecord(input, 'Project input')
      return projects.create({ title, blueprintId })
    }),
    [CHANNELS.projectsRename]: handler((id, title) => projects.rename(projectId(id), title)),
    [CHANNELS.projectsDelete]: handler((id) => projects.delete(projectId(id))),
    [CHANNELS.workspaceGet]: handler((id) => workspace.get(projectId(id))),
    [CHANNELS.workspaceSave]: handler((id, layout) => workspace.save(projectId(id), layout)),
    [CHANNELS.workspaceEnableModule]: handler((id, moduleId) =>
      workspace.enableModule(projectId(id), moduleId)
    ),
    [CHANNELS.workspaceListTemplates]: handler(() => workspace.listTemplates()),
    [CHANNELS.workspaceSaveTemplate]: handler((id, name) =>
      workspace.saveTemplate(projectId(id), name)
    ),
    [CHANNELS.workspaceDeleteTemplate]: handler((id) => workspace.deleteTemplate(templateId(id))),
    [CHANNELS.workspaceApplyTemplate]: handler((id, template) =>
      workspace.applyTemplate(projectId(id), templateId(template))
    ),
    [CHANNELS.settingsGet]: handler(() => settings.get()),
    [CHANNELS.settingsSet]: handler((patch) =>
      settings.set(requireRecord(patch, 'Settings') as Partial<AppSettings>)
    ),
    [CHANNELS.backupsRunNow]: handler(() => backups.runNow()),
    [CHANNELS.backupsList]: handler(() => backups.list()),
    [CHANNELS.backupsOpenFolder]: handler(() => backups.openFolder()),
    [CHANNELS.startupWarnings]: handler(() => warnings())
  }
}
