import { FLUSH_REPLY, FLUSH_REQUEST } from '@shared/ipc'
import type { BrowserWindow, IpcMain, IpcMainEvent } from 'electron'
import { isNavigationAllowed } from './security'

export type FlushOutcome = 'saved' | 'failed' | 'timeout'
export type CloseProblem = 'save' | 'backup'

export interface CloseOptions {
  flush(): Promise<FlushOutcome>
  backupsBusy(): boolean
  backupsIdle(): Promise<void>
  backupTimeoutMs: number
  confirmClose(problem: CloseProblem): Promise<boolean>
}

let requests = 0

function isFromApp(event: IpcMainEvent, appUrl: string): boolean {
  try {
    const url = event.senderFrame?.url
    return typeof url === 'string' && isNavigationAllowed(url, appUrl)
  } catch {
    return false
  }
}

export function requestFlush(
  ipcMain: Pick<IpcMain, 'on' | 'removeListener'>,
  window: BrowserWindow,
  appUrl: string,
  timeoutMs: number
): Promise<FlushOutcome> {
  const { webContents } = window
  if (webContents.isCrashed()) return Promise.resolve('failed')
  if (webContents.isLoading()) return Promise.resolve('saved')
  const id = ++requests
  return new Promise((done) => {
    const finish = (outcome: FlushOutcome) => {
      clearTimeout(timer)
      ipcMain.removeListener(FLUSH_REPLY, onReply)
      done(outcome)
    }
    const onReply = (event: IpcMainEvent, token: unknown, saved: unknown) => {
      if (event.sender !== webContents || token !== id) return
      if (!isFromApp(event, appUrl)) return
      finish(saved === true ? 'saved' : 'failed')
    }
    const timer = setTimeout(() => finish('timeout'), timeoutMs)
    ipcMain.on(FLUSH_REPLY, onReply)
    webContents.send(FLUSH_REQUEST, id)
  })
}

function settlesWithin(task: Promise<void>, timeoutMs: number): Promise<boolean> {
  return new Promise((done) => {
    const timer = setTimeout(() => done(false), timeoutMs)
    const settled = () => {
      clearTimeout(timer)
      done(true)
    }
    task.then(settled, settled)
  })
}

export interface CloseControl {
  allow(): void
  rearm(): void
}

export function guardClose(window: BrowserWindow, options: CloseOptions): CloseControl {
  let allowed = false
  let busy = false

  async function mayClose(problem: CloseProblem): Promise<boolean> {
    try {
      return await options.confirmClose(problem)
    } catch {
      return true
    }
  }

  async function finishThenClose(): Promise<void> {
    let abandonedBackup = false
    do {
      if (!abandonedBackup && options.backupsBusy()) {
        if (!(await settlesWithin(options.backupsIdle(), options.backupTimeoutMs))) {
          if (!(await mayClose('backup'))) return
          abandonedBackup = true
        }
      }
      const outcome = await options.flush().catch((): FlushOutcome => 'failed')
      if (outcome !== 'saved' && !(await mayClose('save'))) return
    } while (!abandonedBackup && options.backupsBusy())
    allowed = true
    if (!window.isDestroyed()) window.close()
  }

  window.on('close', (event) => {
    if (allowed) return
    event.preventDefault()
    if (busy) return
    busy = true
    void finishThenClose().finally(() => {
      busy = false
    })
  })

  return {
    allow: () => {
      allowed = true
    },
    rearm: () => {
      allowed = false
    }
  }
}

export function createBackupTracker() {
  const running = new Set<Promise<unknown>>()
  return {
    track<T>(task: Promise<T>): Promise<T> {
      running.add(task)
      const forget = () => running.delete(task)
      task.then(forget, forget)
      return task
    },
    busy: () => running.size > 0,
    async idle(): Promise<void> {
      while (running.size > 0) await Promise.allSettled(running)
    }
  }
}
