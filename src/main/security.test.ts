import { describe, expect, it, vi } from 'vitest'
import {
  blockDictionaryDownloads,
  buildCsp,
  buildMetaCsp,
  isNavigationAllowed,
  SECURE_WEB_PREFERENCES,
  denyPermissions,
  hardenContents
} from './security'

describe('blockDictionaryDownloads', () => {
  it('points spell checker downloads at a location that is not on the network', () => {
    const session = { setSpellCheckerDictionaryDownloadURL: vi.fn() }
    blockDictionaryDownloads(session)
    expect(session.setSpellCheckerDictionaryDownloadURL).toHaveBeenCalledTimes(1)
    const [url] = session.setSpellCheckerDictionaryDownloadURL.mock.calls[0]
    expect(new URL(url).protocol).toBe('file:')
    expect(new URL(url).host).toBe('')
    expect(url.endsWith('/')).toBe(true)
  })
})

describe('SECURE_WEB_PREFERENCES', () => {
  it('locks down the renderer', () => {
    expect(SECURE_WEB_PREFERENCES).toEqual({
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    })
  })
})

describe('permissions and new contents', () => {
  it('refuses every permission except writing to the clipboard', () => {
    const session = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }
    denyPermissions(session)
    const request = session.setPermissionRequestHandler.mock.calls[0][0]
    const check = session.setPermissionCheckHandler.mock.calls[0][0]
    for (const permission of ['media', 'geolocation', 'notifications', 'openExternal']) {
      const answer = vi.fn()
      request(null, permission, answer)
      expect(answer).toHaveBeenCalledWith(false)
      expect(check(null, permission)).toBe(false)
    }
    expect(check(null, 'clipboard-sanitized-write')).toBe(true)
  })

  it('denies new windows and webviews', () => {
    const contents = { setWindowOpenHandler: vi.fn(), on: vi.fn() }
    hardenContents(contents)
    expect(contents.setWindowOpenHandler.mock.calls[0][0]()).toEqual({ action: 'deny' })
    const event = { preventDefault: vi.fn() }
    contents.on.mock.calls[0][1](event)
    expect(event.preventDefault).toHaveBeenCalled()
  })
})

describe('buildCsp', () => {
  it('is strict in production', () => {
    const csp = buildCsp({ dev: false })
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).not.toContain('http:')
    expect(csp.split('https://').length).toBe(3)
    expect(csp).not.toContain("'unsafe-eval'")
    expect(csp).not.toContain("'unsafe-inline'")
    expect(csp).not.toContain('ws:')
  })

  it('allows the local dev server websocket in development', () => {
    const csp = buildCsp({ dev: true })
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain('ws://localhost:*')
    expect(csp).not.toContain('http:')
    expect(csp.split('https://').length).toBe(3)
    expect(csp).not.toContain("'unsafe-eval'")
  })

  it('allows the inline preamble of the dev server only in development', () => {
    expect(buildCsp({ dev: true })).toContain("script-src 'self' 'unsafe-inline'")
    expect(buildCsp({ dev: false })).toContain("script-src 'self';")
  })
})

describe('buildMetaCsp', () => {
  it('is the production policy without frame-ancestors', () => {
    expect(buildCsp({ dev: false })).toContain('frame-ancestors')
    const meta = buildMetaCsp()
    expect(meta).not.toContain('frame-ancestors')
    expect(meta.split('; ')).toEqual(
      buildCsp({ dev: false })
        .split('; ')
        .filter((directive) => !directive.startsWith('frame-ancestors'))
    )
  })
})

describe('isNavigationAllowed', () => {
  const devUrl = 'http://localhost:5173/'
  const fileUrl = 'file:///C:/app/out/renderer/index.html'

  it('allows the same dev server origin', () => {
    expect(isNavigationAllowed('http://localhost:5173/x', devUrl)).toBe(true)
  })

  it.each([
    'https://example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'http://localhost:5174/',
    'https://localhost:5173/',
    'http://localhost:5173@example.com/',
    'file:///C:/Windows/win.ini',
    'blob:http://localhost:5173/abc',
    'not a url',
    ''
  ])('blocks %s from the dev server', (target) => {
    expect(isNavigationAllowed(target, devUrl)).toBe(false)
  })

  it('allows files inside the renderer folder', () => {
    expect(isNavigationAllowed('file:///C:/app/out/renderer/other.html', fileUrl)).toBe(true)
    expect(isNavigationAllowed(fileUrl, fileUrl)).toBe(true)
  })

  it.each([
    'file:///C:/Windows/win.ini',
    'file:///C:/app/out/renderer-evil/index.html',
    'file://evil-host/C:/app/out/renderer/index.html',
    'file:///C:/app/out/renderer/../secret.html',
    'file:///C:/app/out/renderer/%2e%2e/secret.html',
    'file:///C:/app/out/renderer/..%2F..%2Fsecret.html',
    'file:///C:/app/out/renderer/..%5C..%5Csecret.html',
    'http://localhost:5173/',
    'https://example.com',
    'javascript:alert(1)',
    'data:text/html,hi'
  ])('blocks %s from the built app', (target) => {
    expect(isNavigationAllowed(target, fileUrl)).toBe(false)
  })

  it('works when the app folder has spaces and Arabic characters', () => {
    const appUrl = 'file:///C:/Users/%D9%83%D8%A7%D8%AA%D8%A8/My%20Apps/renderer/index.html'
    expect(isNavigationAllowed('file:///C:/Users/كاتب/My Apps/renderer/other.html', appUrl)).toBe(true)
    expect(isNavigationAllowed('file:///C:/Users/كاتب/My Apps/other.html', appUrl)).toBe(false)
  })

  it('blocks everything when the app url is not a file or web url', () => {
    expect(isNavigationAllowed('data:text/html,hi', 'data:text/html,hi')).toBe(false)
    expect(isNavigationAllowed('file:///C:/app/index.html', '')).toBe(false)
  })
})
