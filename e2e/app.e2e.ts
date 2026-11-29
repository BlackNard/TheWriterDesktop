import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(__dirname, '..')
const ELECTRON = createRequire(__filename)('electron') as unknown as string
const NOVEL_TITLE = 'رواية الاختبار'
const BLANK_TITLE = 'Blank notebook'
const REMOTE_SCHEME = /^(https?|wss?):/i
const NETWORK_PROBE = 'http://127.0.0.1:65000/netlog-probe'
const DICTIONARY_LOCALE = 'de'

interface Session {
  app: ElectronApplication
  page: Page
  problems: string[]
  requests: string[]
  netLog: string
}

let temporary = ''
let userData = ''
let launches = 0
let running: ElectronApplication[] = []

test.beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), 'thewriter-e2e-'))
  userData = join(temporary, 'مكتبة الكاتب')
  running = []
})

test.afterEach(async () => {
  for (const app of running) {
    await app.close().catch(() => app.process().kill())
  }
  rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

function environment(): Record<string, string> {
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined &&
      !['ELECTRON_RENDERER_URL', 'ELECTRON_RUN_AS_NODE'].includes(entry[0])
  )
  return {
    ...Object.fromEntries(inherited),
    THEWRITER_HEADLESS: '1',
    THEWRITER_USER_DATA: userData
  }
}

function appArguments(netLog: string, locale = 'en-US'): string[] {
  return [ROOT, `--lang=${locale}`, `--log-net-log=${netLog}`]
}

async function launch(locale?: string): Promise<Session> {
  const netLog = join(temporary, `net-${++launches}.json`)
  const app = await _electron.launch({ args: appArguments(netLog, locale), env: environment() })
  running.push(app)
  const problems: string[] = []
  const requests: string[] = []
  app.process().stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString()
    if (text.includes('TheWriter ')) problems.push(`main process: ${text}`)
  })
  const context = app.context()
  context.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  context.on('weberror', (failure) => problems.push(`uncaught: ${failure.error().message}`))
  context.on('request', (request) => {
    if (REMOTE_SCHEME.test(request.url())) requests.push(request.url())
  })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`)
    })
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('load')
  await page.reload()
  return { app, page, problems, requests, netLog }
}

function visibility(app: ElectronApplication): Promise<boolean[]> {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => window.isVisible())
  )
}

function evaluateInPage(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((done) => {
        setTimeout(() => {
          try {
            globalThis.eval('1')
            done('allowed')
          } catch (error) {
            done((error as Error).name)
          }
        }, 0)
      })
  )
}

function remoteUrlsIn(netLog: string): string[] {
  const urls = readFileSync(netLog, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]*)"/gi)
  return [...new Set([...urls].map((match) => match[1]))]
}

async function verifyAndClose(session: Session): Promise<void> {
  expect(await visibility(session.app)).toEqual([false])
  expect(session.page.url()).toMatch(/^file:/)
  expect(session.problems).toEqual([])
  expect(await evaluateInPage(session.page)).toBe('EvalError')
  await expect
    .poll(() => session.problems.some((problem) => problem.includes('CSP violation: script-src')))
    .toBe(true)
  expect(session.requests).toEqual([])
  await session.app.evaluate(
    ({ net }, url) =>
      net.fetch(url).then(
        () => undefined,
        () => undefined
      ),
    NETWORK_PROBE
  )
  await session.app.close()
  running = running.filter((app) => app !== session.app)
  expect(remoteUrlsIn(session.netLog)).toEqual([NETWORK_PROBE])
}

function sidebarLinks(page: Page) {
  return page.getByRole('navigation', { name: 'Sections' }).getByRole('link')
}

async function createProject(page: Page, opener: string, type: RegExp, title: string) {
  await page.getByRole('button', { name: opener }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: type }).check()
  await dialog.getByRole('textbox', { name: 'Title' }).fill(title)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(dialog).toBeHidden()
}

function savedSidebar(page: Page, title: string): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    const { writer } = window as unknown as {
      writer: {
        projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
        workspace: {
          get(id: string): Promise<{
            value: { modules: { moduleId: string; label: string | null; hidden: boolean }[] }
          }>
        }
      }
    }
    const project = (await writer.projects.list()).value.find((entry) => entry.title === wanted)
    if (!project) return []
    const layout = (await writer.workspace.get(project.id)).value
    return layout.modules.map(
      (entry) => `${entry.moduleId}|${entry.label ?? ''}|${entry.hidden ? 'hidden' : 'shown'}`
    )
  }, title)
}

function startSecondInstance(): Promise<number | null> {
  const child = spawn(ELECTRON, appArguments(join(temporary, 'net-second.json')), {
    env: environment(),
    stdio: 'ignore'
  })
  return new Promise((done, fail) => {
    const timer = setTimeout(() => {
      child.kill()
      fail(new Error('The second instance kept running'))
    }, 20_000)
    child.on('error', fail)
    child.on('exit', (code) => {
      clearTimeout(timer)
      done(code)
    })
  })
}

test('creates, customizes and keeps projects without touching the network', async () => {
  const first = await launch(DICTIONARY_LOCALE)
  const { page } = first

  await test.step('the library starts empty', async () => {
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
  })

  await test.step('a novel opens with every section', async () => {
    await createProject(page, 'Create your first project', /^Novel/, NOVEL_TITLE)
    await expect(sidebarLinks(page)).toHaveCount(15)
    await page.getByRole('link', { name: 'Back to library' }).click()
  })

  await test.step('a blank project opens with the essentials', async () => {
    await createProject(page, 'New project', /^Blank/, BLANK_TITLE)
    await expect(sidebarLinks(page)).toHaveCount(4)
  })

  await test.step('the blank project is customized', async () => {
    await page.getByRole('button', { name: 'Customize' }).click()
    await page.getByRole('button', { name: 'Add Characters' }).click()
    await expect(sidebarLinks(page)).toHaveCount(5)
    const name = page.getByRole('textbox', { name: 'Name of Notes' })
    await name.fill('Ideas')
    await name.press('Enter')
    await page.getByRole('button', { name: 'Hide Search' }).click()
    await expect(sidebarLinks(page)).toHaveText(['Manuscript', 'Ideas', 'Dashboard', 'Characters'])
    await expect
      .poll(() => savedSidebar(page, BLANK_TITLE))
      .toEqual([
        'manuscript||shown',
        'notes|Ideas|shown',
        'search||hidden',
        'dashboard||shown',
        'characters||shown'
      ])
  })

  await test.step('a second launch hands over to the first', async () => {
    await first.app.evaluate(({ app }) => {
      const state = globalThis as unknown as { secondInstances: number }
      state.secondInstances = 0
      app.on('second-instance', () => {
        state.secondInstances += 1
      })
    })
    expect(await startSecondInstance()).toBe(0)
    await expect
      .poll(() =>
        first.app.evaluate(
          () => (globalThis as unknown as { secondInstances: number }).secondInstances
        )
      )
      .toBe(1)
  })

  await verifyAndClose(first)

  const second = await launch()

  await test.step('everything is still there after a restart', async () => {
    const reopened = second.page
    await expect(reopened.getByText(NOVEL_TITLE, { exact: true })).toBeVisible()
    await reopened.getByRole('button', { name: new RegExp(`^${BLANK_TITLE}`) }).click()
    await expect(sidebarLinks(reopened)).toHaveText([
      'Manuscript',
      'Ideas',
      'Dashboard',
      'Characters'
    ])
  })

  await test.step('a daily backup exists', async () => {
    const daily = readdirSync(join(userData, 'backups')).filter((name) =>
      /^daily-\d{4}-\d{2}-\d{2}\.db$/.test(name)
    )
    expect(daily.length).toBeGreaterThan(0)
  })

  await test.step('a name typed just before closing is not lost', async () => {
    await second.page.getByRole('button', { name: 'Customize' }).click()
    await second.page.getByRole('textbox', { name: 'Name of Ideas' }).fill('Last words')
  })

  await verifyAndClose(second)

  const third = await launch()

  await test.step('the last edit is there', async () => {
    await third.page.getByRole('button', { name: new RegExp(`^${BLANK_TITLE}`) }).click()
    await expect(sidebarLinks(third.page)).toHaveText([
      'Manuscript',
      'Last words',
      'Dashboard',
      'Characters'
    ])
  })

  await verifyAndClose(third)
})
