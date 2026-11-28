import { CHANNELS, type Bridge, type Channel, type IpcResult, type WriterApi } from '@shared/ipc'
import { contextBridge, ipcRenderer } from 'electron'

function invoking<A extends unknown[], R>(channel: Channel): (...args: A) => Promise<IpcResult<R>> {
  return (...args) => ipcRenderer.invoke(channel, ...args)
}

const bridge: Bridge<WriterApi> = {
  projects: {
    list: invoking(CHANNELS.projectsList),
    get: invoking(CHANNELS.projectsGet),
    create: invoking(CHANNELS.projectsCreate),
    rename: invoking(CHANNELS.projectsRename),
    delete: invoking(CHANNELS.projectsDelete)
  },
  workspace: {
    get: invoking(CHANNELS.workspaceGet),
    save: invoking(CHANNELS.workspaceSave),
    enableModule: invoking(CHANNELS.workspaceEnableModule),
    listTemplates: invoking(CHANNELS.workspaceListTemplates),
    saveTemplate: invoking(CHANNELS.workspaceSaveTemplate),
    deleteTemplate: invoking(CHANNELS.workspaceDeleteTemplate),
    applyTemplate: invoking(CHANNELS.workspaceApplyTemplate)
  },
  settings: {
    get: invoking(CHANNELS.settingsGet),
    set: invoking(CHANNELS.settingsSet)
  },
  backups: {
    runNow: invoking(CHANNELS.backupsRunNow),
    list: invoking(CHANNELS.backupsList),
    openFolder: invoking(CHANNELS.backupsOpenFolder)
  },
  startup: {
    warnings: invoking(CHANNELS.startupWarnings)
  }
}

contextBridge.exposeInMainWorld('writer', bridge)
