import type { Updater } from './updateService'

export interface AutoUpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowDowngrade: boolean
  allowPrerelease: boolean
  requestHeaders: Record<string, string> | null
  logger: {
    info(message?: unknown): void
    warn(message?: unknown): void
    error(message?: unknown): void
  } | null
  checkForUpdates(): Promise<{
    isUpdateAvailable: boolean
    updateInfo: { version: string }
  } | null>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent: boolean, isForceRunAfter: boolean): void
  on(event: string, listener: (value: never) => void): unknown
  removeListener(event: string, listener: (value: never) => void): unknown
}

const NO_INSTALLATION_ID = '00000000-0000-0000-0000-000000000000'

export function createUpdater(auto: AutoUpdaterLike, log: (line: string) => void): Updater {
  auto.autoDownload = false
  auto.autoInstallOnAppQuit = false
  auto.allowDowngrade = false
  auto.allowPrerelease = false
  auto.requestHeaders = { 'x-user-staging-id': NO_INSTALLATION_ID }
  auto.logger = {
    info: () => {},
    warn: (message) => log(String(message)),
    error: (message) => log(String(message))
  }
  let lastError: Error | null = null
  auto.on('error', (error: Error) => {
    lastError = error
  })
  return {
    async check() {
      const result = await auto.checkForUpdates()
      return result?.isUpdateAvailable ? result.updateInfo.version : null
    },
    async download(progress) {
      const forward = (info: { percent: number }) => progress(info.percent)
      auto.on('download-progress', forward)
      try {
        await auto.downloadUpdate()
      } finally {
        auto.removeListener('download-progress', forward)
      }
    },
    install() {
      lastError = null
      auto.quitAndInstall(true, true)
      if (lastError) throw lastError
    }
  }
}
