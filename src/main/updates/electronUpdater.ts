import type { Updater } from './updateService'

export interface AutoUpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowDowngrade: boolean
  allowPrerelease: boolean
  checkForUpdates(): Promise<{
    isUpdateAvailable: boolean
    updateInfo: { version: string }
  } | null>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(isSilent: boolean, isForceRunAfter: boolean): void
  on(event: string, listener: (value: never) => void): unknown
  removeListener(event: string, listener: (value: never) => void): unknown
}

export function createUpdater(auto: AutoUpdaterLike): Updater {
  auto.autoDownload = false
  auto.autoInstallOnAppQuit = false
  auto.allowDowngrade = false
  auto.allowPrerelease = false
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
