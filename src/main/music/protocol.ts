import { dialog, protocol, session } from 'electron'
import { AUDIO_EXTENSIONS, MUSIC_SCHEME, PLAYER_ORIGINS } from '@shared/music'
import { audioResponse } from './audioResponse'

export function reserveMusicScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MUSIC_SCHEME, privileges: { standard: true, secure: true, stream: true } }
  ])
}

export function serveMusic(fileOf: (id: string) => string | null): void {
  protocol.handle(MUSIC_SCHEME, (request) => {
    const id = new URL(request.url).pathname.slice(1)
    return audioResponse(fileOf(id), request.headers.get('range'))
  })
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: [`${PLAYER_ORIGINS[0]}/*`] },
    (details, callback) => {
      callback({
        requestHeaders: { ...details.requestHeaders, Referer: 'https://localhost/' }
      })
    }
  )
}

export async function chooseAudioFiles(): Promise<string[]> {
  const chosen = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: [...AUDIO_EXTENSIONS] }]
  })
  return chosen.canceled ? [] : chosen.filePaths
}
