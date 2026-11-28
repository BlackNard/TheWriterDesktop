import { CHANNELS, INTERNAL_ERROR_MESSAGE, type Channel, type IpcResult } from '@shared/ipc'
import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { isNavigationAllowed } from '../security'
import type { IpcHandler } from './handlers'

function isTrustedSender(event: IpcMainInvokeEvent, appUrl: string): boolean {
  try {
    const url = event.senderFrame?.url
    return typeof url === 'string' && isNavigationAllowed(url, appUrl)
  } catch {
    return false
  }
}

function refusal(): IpcResult<never> {
  return { ok: false, error: { code: 'internal', message: INTERNAL_ERROR_MESSAGE } }
}

export function registerIpc(
  ipcMain: Pick<IpcMain, 'handle'>,
  handlers: Record<Channel, IpcHandler>,
  appUrl: string
): void {
  for (const channel of Object.values(CHANNELS)) {
    ipcMain.handle(channel, async (event, ...args) =>
      isTrustedSender(event, appUrl) ? handlers[channel](...args) : refusal()
    )
  }
}
