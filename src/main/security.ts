import { MUSIC_SCHEME, PLAYER_ORIGINS } from '../shared/music'

export const SECURE_WEB_PREFERENCES = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false
} as const

const NO_DICTIONARY_DOWNLOADS_URL = 'file:///thewriter-no-dictionary-downloads/'

export function blockDictionaryDownloads(session: {
  setSpellCheckerDictionaryDownloadURL(url: string): void
}): void {
  session.setSpellCheckerDictionaryDownloadURL(NO_DICTIONARY_DOWNLOADS_URL)
}

const ALLOWED_PERMISSIONS = ['clipboard-sanitized-write']

export function denyPermissions(session: {
  setPermissionRequestHandler(
    handler: (contents: unknown, permission: string, answer: (granted: boolean) => void) => void
  ): void
  setPermissionCheckHandler(handler: (contents: unknown, permission: string) => boolean): void
}): void {
  session.setPermissionRequestHandler((_contents, permission, answer) =>
    answer(ALLOWED_PERMISSIONS.includes(permission))
  )
  session.setPermissionCheckHandler((_contents, permission) =>
    ALLOWED_PERMISSIONS.includes(permission)
  )
}

export function hardenContents(contents: {
  setWindowOpenHandler(handler: () => { action: 'deny' }): void
  on(event: 'will-attach-webview', handler: (event: { preventDefault(): void }) => void): void
}): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-attach-webview', (event) => event.preventDefault())
}

export function buildCsp({ dev }: { dev: boolean }): string {
  const devInline = dev ? " 'unsafe-inline'" : ''
  const devSocket = dev ? ' ws://localhost:*' : ''
  return [
    "default-src 'self'",
    `script-src 'self'${devInline}`,
    `style-src 'self'${devInline}`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${devSocket}`,
    "object-src 'none'",
    `media-src ${MUSIC_SCHEME}:`,
    `frame-src ${PLAYER_ORIGINS.join(' ')}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
}

export function buildMetaCsp(): string {
  return buildCsp({ dev: false })
    .split('; ')
    .filter((directive) => !directive.startsWith('frame-ancestors '))
    .join('; ')
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

export function isNavigationAllowed(targetUrl: string, appUrl: string): boolean {
  const target = parseUrl(targetUrl)
  const app = parseUrl(appUrl)
  if (!target || !app || target.protocol !== app.protocol) return false
  if (app.protocol === 'http:' || app.protocol === 'https:') return target.origin === app.origin
  if (app.protocol !== 'file:') return false
  const appDirectory = new URL('./', app).pathname
  return (
    target.host === app.host &&
    target.pathname.startsWith(appDirectory) &&
    !/%2f|%5c/i.test(target.pathname)
  )
}
