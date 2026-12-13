import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import {
  mkdirSync,
  copyFileSync,
  writeFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runRoot } from './run'

const ROOT = resolve(__dirname, '..')
const ELECTRON = createRequire(__filename)('electron') as unknown as string
const NOVEL_TITLE = 'رواية الاختبار'
const BLANK_TITLE = 'Blank notebook'
const STORY_TITLE = 'Story'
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
  temporary = mkdtempSync(join(runRoot(), 'thewriter-e2e-'))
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

async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Menu', exact: true })).toBeVisible()
}

async function closeMenu(page: Page) {
  await page.getByRole('button', { name: 'Close menu' }).click()
  await expect(page.getByRole('dialog', { name: 'Menu', exact: true })).toBeHidden()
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
    await expect(page.getByRole('heading', { name: 'No novels yet' })).toBeVisible()
  })

  await test.step('the shipped fonts load without the network', async () => {
    const loaded = await page.evaluate(async () => {
      const faces = [
        '14px "IBM Plex Sans"',
        '14px "IBM Plex Sans Arabic"',
        '18px "Literata Variable"',
        '18px "Noto Naskh Arabic"'
      ]
      const used = await Promise.all(faces.map((face) => document.fonts.load(face, 'Aa ب')))
      return used.map((list) => [...new Set(list.map((font) => `${font.family}:${font.status}`))])
    })
    expect(loaded).toEqual([
      ['IBM Plex Sans:loaded'],
      ['IBM Plex Sans Arabic:loaded'],
      ['Literata Variable:loaded'],
      ['Noto Naskh Arabic:loaded']
    ])
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(
      /^"IBM Plex Sans"/
    )
  })

  await test.step('a novel opens with every section', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, NOVEL_TITLE)
    await openMenu(page)
    await expect(sidebarLinks(page)).toHaveCount(5)
    await closeMenu(page)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
  })

  await test.step('a blank project opens with the essentials', async () => {
    await createProject(page, 'New novel', /^Blank/, BLANK_TITLE)
    await openMenu(page)
    await expect(sidebarLinks(page)).toHaveCount(2)
    await closeMenu(page)
  })

  await test.step('the blank project is customized', async () => {
    await openMenu(page)
    await page.getByRole('button', { name: 'Customize' }).click()
    await page.getByRole('button', { name: 'Add Story bible' }).click()
    await expect(sidebarLinks(page)).toHaveCount(3)
    const name = page.getByRole('textbox', { name: 'Name of Ideas' })
    await name.fill('Scraps')
    await name.press('Enter')
    await page.getByRole('button', { name: 'Hide Story bible' }).click()
    await expect(sidebarLinks(page)).toHaveText(['Manuscript', 'Scraps'])
    await expect
      .poll(() => savedSidebar(page, BLANK_TITLE))
      .toEqual(['manuscript||shown', 'ideas|Scraps|shown', 'bible||hidden'])
    await closeMenu(page)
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
    await openMenu(reopened)
    await expect(sidebarLinks(reopened)).toHaveText(['Manuscript', 'Scraps'])
    await closeMenu(reopened)
  })

  await test.step('a daily backup exists', async () => {
    const daily = readdirSync(join(userData, 'backups')).filter((name) =>
      /^daily-\d{4}-\d{2}-\d{2}\.db$/.test(name)
    )
    expect(daily.length).toBeGreaterThan(0)
  })

  await test.step('a name typed just before closing is not lost', async () => {
    await openMenu(second.page)
    await second.page.getByRole('button', { name: 'Customize' }).click()
    await second.page.getByRole('textbox', { name: 'Name of Scraps' }).fill('Last words')
  })

  await verifyAndClose(second)

  const third = await launch()

  await test.step('the last edit is there', async () => {
    await third.page.getByRole('button', { name: new RegExp(`^${BLANK_TITLE}`) }).click()
    await openMenu(third.page)
    await expect(sidebarLinks(third.page)).toHaveText(['Manuscript', 'Last words'])
  })

  await verifyAndClose(third)
})

function savedManuscript(page: Page, title: string): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    interface Entry {
      id: string
      parentId: string | null
      title: string
      status: string
      synopsis: string
    }
    const { writer } = window as unknown as {
      writer: {
        projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
        manuscript: { list(id: string): Promise<{ value: Entry[] }> }
      }
    }
    const project = (await writer.projects.list()).value.find((entry) => entry.title === wanted)
    if (!project) return []
    const items = (await writer.manuscript.list(project.id)).value
    return items.map((item) => {
      const parent = items.find((other) => other.id === item.parentId)
      return `${parent ? `${parent.title}/` : ''}${item.title}|${item.status}|${item.synopsis}`
    })
  }, title)
}

function row(page: Page, title: string) {
  return page.getByRole('button', { name: `Details of ${title}`, exact: true })
}

test('plans a manuscript, reorders it and keeps it, also right to left', async () => {
  const first = await launch()
  const { page } = first

  await test.step('chapters are created', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await expect(row(page, 'Chapter 1')).toBeVisible()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await expect(row(page, 'Chapter 2')).toBeVisible()
    await expect(page.getByRole('button', { name: 'New part' })).toHaveCount(0)
  })

  await test.step('a chapter is dragged above another', async () => {
    await row(page, 'Chapter 2').dragTo(row(page, 'Chapter 1'), { targetPosition: { x: 10, y: 2 } })
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 2|draft|', 'Chapter 1|draft|'])
    await expect(page.locator('.node .chapter-number')).toHaveText(['1', '2'])
    await expect(row(page, 'Chapter 2')).toHaveAccessibleDescription('1')
  })

  await test.step('a chapter is moved with the keyboard', async () => {
    await row(page, 'Chapter 2').focus()
    await page.keyboard.press('Alt+ArrowDown')
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 1|draft|', 'Chapter 2|draft|'])
    await expect(row(page, 'Chapter 2')).toHaveAccessibleDescription('2')
    await row(page, 'Chapter 2').focus()
    await page.keyboard.press('Alt+ArrowUp')
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 2|draft|', 'Chapter 1|draft|'])
  })

  await test.step('planning fields are added', async () => {
    await page.getByRole('combobox', { name: 'Status of Chapter 2' }).selectOption('revision')
    await row(page, 'Chapter 2').click()
    await page.getByRole('textbox', { name: 'Synopsis' }).fill('The storm arrives')
    await page.getByRole('radio', { name: 'Corkboard' }).check({ force: true })
    await expect(page.getByRole('list', { name: 'Manuscript outline' })).toContainText(
      'The storm arrives'
    )
    await expect(page.locator('.node .chapter-number')).toHaveText(['1', '2'])
    const grip = (await page.locator('.node .drag-handle').first().boundingBox())!
    const number = (await page.locator('.node .chapter-number').first().boundingBox())!
    expect(Math.abs(grip.y + grip.height / 2 - (number.y + number.height / 2))).toBeLessThan(6)
    await shot(page, 'numbered-cards')
    await page.getByRole('radio', { name: 'List' }).check({ force: true })
    await page.getByRole('button', { name: 'Close details' }).click()
    await page.getByRole('button', { name: 'Add synopsis to Chapter 1' }).click()
    await page.getByRole('textbox', { name: 'Synopsis of Chapter 1' }).fill('The calm before')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Edit synopsis of Chapter 1' })).toBeFocused()
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 2|revision|The storm arrives', 'Chapter 1|draft|The calm before'])
    await shot(page, 'numbered-list')
    await page.getByRole('link', { name: 'Write Chapter 1', exact: true }).click()
    await expect(
      page.getByRole('textbox', { name: 'Title', exact: true })
    ).toHaveAccessibleDescription('2')
    await shot(page, 'numbered-writing')
    await page.getByRole('link', { name: 'Back to outline' }).click()
  })

  await test.step('the first click after typing a synopsis does what was clicked', async () => {
    const field = (name: string) => page.getByRole('textbox', { name: `Synopsis of ${name}` })
    const edit = (name: string) => page.getByRole('button', { name: `Edit synopsis of ${name}` })
    const details = page.getByRole('complementary', { name: 'Details' })
    await edit('Chapter 2').click()
    await field('Chapter 2').fill('The storm breaks')
    await edit('Chapter 1').click()
    await expect(field('Chapter 1')).toBeFocused()
    await expect(edit('Chapter 2')).toHaveText('The storm breaks')
    await page.keyboard.press('Escape')
    await edit('Chapter 2').click()
    await row(page, 'Chapter 1').click()
    await expect(details).toBeVisible()
    await page.getByRole('button', { name: 'Close details' }).click()
    await edit('Chapter 2').click()
    await field('Chapter 2').fill('The storm arrives')
    await page.getByRole('link', { name: 'Write Chapter 1', exact: true }).click()
    await expect(textBox(page, 'Chapter 1')).toBeVisible()
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await expect(edit('Chapter 2')).toHaveText('The storm arrives')
  })

  await test.step('a synopsis stays open while another window has the focus', async () => {
    const field = page.getByRole('textbox', { name: 'Synopsis of Chapter 2' })
    await page.getByRole('button', { name: 'Edit synopsis of Chapter 2' }).click()
    await field.fill('The storm waits')
    await field.dispatchEvent('focusout', { bubbles: true })
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toContain('Chapter 2|revision|The storm waits')
    await expect(field).toBeFocused()
    await field.fill('The storm arrives')
    await page.keyboard.press('Escape')
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toContain('Chapter 2|revision|The storm arrives')
    await page.getByRole('radio', { name: 'Corkboard' }).check({ force: true })
  })

  await test.step('only the outline scrolls, never the whole window', async () => {
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await expect(row(page, 'Chapter 4')).toBeVisible()
    const resize = (height: number) =>
      first.app.evaluate(({ BrowserWindow }, next) => {
        const window = BrowserWindow.getAllWindows()[0]
        const [width, before] = window.getContentSize()
        window.setContentSize(width, next)
        return before
      }, height)
    const height = await resize(420)
    const overflow = () =>
      page.evaluate(() => {
        const main = document.querySelector('.workspace-main')!
        return {
          outline: main.scrollHeight > main.clientHeight,
          window: [document.documentElement, document.getElementById('root')!].map(
            (element) => element.scrollHeight - element.clientHeight
          )
        }
      })
    await expect.poll(overflow).toEqual({ outline: true, window: [0, 0] })
    await resize(height)
    for (const name of ['Chapter 4', 'Chapter 3']) {
      await row(page, name).click()
      await page.getByRole('button', { name: 'Delete', exact: true }).click()
      await expect(page.getByRole('dialog')).toContainText('snapshots')
      await page.getByRole('button', { name: 'Delete permanently' }).click()
      await expect(row(page, name)).toHaveCount(0)
    }
  })

  await verifyAndClose(first)

  const second = await launch()
  const expected = ['Chapter 2|revision|The storm arrives', 'Chapter 1|draft|The calm before']

  await test.step('order and fields survive a restart', async () => {
    await second.page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await expect(row(second.page, 'Chapter 2')).toBeVisible()
    expect(await savedManuscript(second.page, STORY_TITLE)).toEqual(expected)
    await expect(second.page.getByRole('radio', { name: 'Corkboard' })).toBeChecked()
    await expect(
      second.page.getByRole('button', { name: 'Edit synopsis of Chapter 1' })
    ).toHaveText('The calm before')
  })

  await test.step('cards are dragged in an Arabic, right to left window', async () => {
    await second.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1280, 1600)
    })
    const reopened = second.page
    await reopened.getByRole('link', { name: 'Library', exact: true }).click()
    await openMenu(reopened)
    await reopened.getByRole('link', { name: 'Settings' }).click()
    await reopened.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await expect(reopened.locator('html')).toHaveAttribute('dir', 'rtl')
    await reopened.locator('a[href="/"]').click()
    await reopened.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    const card = (title: string) =>
      reopened.getByRole('button', { name: `تفاصيل ${title}`, exact: true })
    await reopened.getByRole('button', { name: 'فصل جديد' }).click()
    await expect(card('الفصل 3')).toBeVisible()
    await reopened.getByRole('button', { name: 'إغلاق التفاصيل' }).click()
    const target = reopened
      .locator('[data-node]')
      .filter({ has: card('Chapter 2') })
      .locator('[data-drop-target]')
      .first()
    const box = (await target.boundingBox())!
    await card('الفصل 3').dragTo(target, {
      targetPosition: { x: box.width - 5, y: box.height / 2 }
    })
    await expect
      .poll(() => savedManuscript(reopened, STORY_TITLE))
      .toEqual(['الفصل 3|draft|', ...expected])
    const right = (await card('الفصل 3').boundingBox())!.x
    const left = (await card('Chapter 2').boundingBox())!.x
    expect(right).toBeGreaterThan(left)
  })

  await verifyAndClose(second)
})

function savedText(page: Page, projectTitle: string, itemTitle: string): Promise<string> {
  return page.evaluate(
    async ([project, item]) => {
      const { writer } = window as unknown as {
        writer: {
          projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
          manuscript: {
            list(id: string): Promise<{ value: { id: string; title: string }[] }>
            get(id: string): Promise<{ value: { body: unknown } }>
          }
        }
      }
      const owner = (await writer.projects.list()).value.find((entry) => entry.title === project)
      if (!owner) return ''
      const found = (await writer.manuscript.list(owner.id)).value.find(
        (entry) => entry.title === item
      )
      if (!found) return ''
      return JSON.stringify((await writer.manuscript.get(found.id)).value.body)
    },
    [projectTitle, itemTitle]
  )
}

function textBox(page: Page, title: string) {
  return page.getByRole('textbox', { name: `Text of ${title}`, exact: true })
}

function pasteHtml(page: Page, html: string): Promise<void> {
  return page.evaluate((markup) => {
    const data = new DataTransfer()
    data.setData('text/html', markup)
    data.setData('text/plain', 'pasted')
    document
      .querySelector('.ProseMirror')!
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, html)
}

test('writes chapters and never loses text', async () => {
  const first = await launch()
  const { page } = first

  await test.step('a chapter is written and counted', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The sea was quiet')
    await expect(page.getByText('Words: 4')).toBeVisible()
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 1')).toContain('quiet')
  })

  await test.step('formatting and pasting keep the security policy', async () => {
    await page.keyboard.press('Control+A')
    await page.getByRole('button', { name: 'Center' }).click()
    await page.getByRole('button', { name: 'Bold' }).click()
    await expect(page.locator('.ProseMirror p[data-align="center"] strong')).toHaveCount(1)
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await pasteHtml(
      page,
      '<p style="color: red; text-align: right"><span style="font-weight: 700">Pasted</span> words</p>'
    )
    await expect(textBox(page, 'Chapter 1')).toContainText('Pasted words')
    await expect(page.locator('.ProseMirror strong', { hasText: 'Pasted' })).toHaveCount(1)
    await expect(page.locator('.ProseMirror [style]:not(.page-gap):not(.page-last)')).toHaveCount(0)
    await expect(page.locator('style')).toHaveCount(0)
  })

  await test.step('each chapter has its own direction', async () => {
    await page.getByRole('link', { name: 'Next' }).click()
    await textBox(page, 'Chapter 2').click()
    await page.getByRole('button', { name: 'Right to left' }).click()
    await expect(page.locator('.writing-page')).toHaveAttribute('dir', 'rtl')
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.type('كان البحر هادئا')
  })

  await test.step('text is saved on the way to another project', async () => {
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 2')).toContain('هادئا')
    await createProject(page, 'New novel', /^Blank/, BLANK_TITLE)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('The sea was quiet')
    await expect(page.locator('.writing-page')).toHaveAttribute('dir', 'ltr')
  })

  await test.step('words typed just before closing are kept', async () => {
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' until midnight')
  })

  await verifyAndClose(first)

  const second = await launch()

  await test.step('everything is there after a restart', async () => {
    await second.page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await second.page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await expect(textBox(second.page, 'Chapter 1')).toContainText('until midnight')
    await second.page.getByRole('link', { name: 'Next' }).click()
    await expect(textBox(second.page, 'Chapter 2')).toContainText('كان البحر هادئا')
    await expect(second.page.locator('.writing-page')).toHaveAttribute('dir', 'rtl')
  })

  await verifyAndClose(second)
})

function lines(count: number, prefix: string): string {
  return Array.from({ length: count }, (_, index) => `<p>${prefix} ${index + 1}</p>`).join('')
}

test('writes on Word-style pages', async () => {
  const session = await launch()
  const { page } = session
  const position = page.locator('.page-count')

  await test.step('text flows onto a second page and back', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await expect(position).toHaveText('Page 1 of 1')
    await pasteHtml(page, lines(50, 'Line'))
    await expect(position).toHaveText('Page 2 of 2')
    await expect(page.locator('.page-gap')).toHaveCount(1)
    await page.locator('.page-gap').scrollIntoViewIfNeeded()
    await shot(page, 'pages-light')
    for (let index = 0; index < 30; index += 1) await page.keyboard.press('Shift+ArrowUp')
    await page.keyboard.press('Delete')
    await expect(position).toHaveText('Page 1 of 1')
    await expect(page.locator('.page-gap')).toHaveCount(0)
  })

  await test.step('a manual break starts a page with Ctrl+Enter', async () => {
    await page.keyboard.press('Control+Enter')
    await expect(page.locator('.page-break')).toHaveCount(1)
    await expect(position).toHaveText('Page 2 of 2')
    await page.keyboard.type('After the break')
    await expect(textBox(page, 'Chapter 1')).toContainText('After the break')
    await expect(position).toHaveText('Page 2 of 2')
  })

  await test.step('the caret crosses the gap with the arrow keys', async () => {
    await page.keyboard.press('Control+Home')
    await expect(position).toHaveText('Page 1 of 2')
    for (let index = 0; index < 60; index += 1) await page.keyboard.press('ArrowDown')
    await expect(position).toHaveText('Page 2 of 2')
    for (let index = 0; index < 60; index += 1) await page.keyboard.press('ArrowUp')
    await expect(position).toHaveText('Page 1 of 2')
  })

  await test.step('finding and marking words do not move the pages', async () => {
    await page.keyboard.press('Control+F')
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill('Line')
    await expect(page.locator('.page-gap, .page-last')).toHaveCount(2)
    await expect(position).toHaveText(/of 2$/)
    await page.keyboard.press('Escape')
  })

  await test.step('a hundred pages open quickly and keep up with typing', async () => {
    await page.keyboard.press('Control+A')
    await pasteHtml(page, lines(3800, 'Row'))
    await expect(position).toHaveText(/of 1\d\d$/, { timeout: 30000 })
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    const opened = Date.now()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await expect(position).toHaveText(/Page 1 of 1\d\d$/, { timeout: 10000 })
    expect(Date.now() - opened).toBeLessThan(4000)
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    const typed = Date.now()
    await page.keyboard.type('x')
    await expect(textBox(page, 'Chapter 1')).toContainText('x')
    expect(Date.now() - typed).toBeLessThan(2000)
  })

  await test.step('an Arabic chapter flows right to left', async () => {
    await page.getByRole('button', { name: 'Right to left' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+A')
    await pasteHtml(page, lines(50, 'سطر'))
    await expect(page.locator('.writing-page')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('.page-gap')).toHaveCount(1)
    await page.locator('.page-gap').scrollIntoViewIfNeeded()
    await shot(page, 'pages-arabic')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'pages-dark')
  })

  await verifyAndClose(session)
})

interface Recorded {
  count: number
  starts: string[]
  drift: number[]
}

async function recordPages(page: Page): Promise<Recorded> {
  const position = page.locator('.page-count')
  let last = ''
  await expect
    .poll(
      async () => {
        const now = (await position.textContent()) ?? ''
        const same = now === last && /of \d+/.test(now)
        last = now
        return same
      },
      { intervals: [600], timeout: 30_000 }
    )
    .toBe(true)
  const count = Number(/of (\d+)/.exec(last)![1])
  const starts = await page.evaluate(() => {
    const root = document.querySelector('.ProseMirror')!
    return [...root.querySelectorAll('.page-gap')].map((gap) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      walker.currentNode = gap
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if ((node.parentElement as Element).closest('.page-gap, .page-last, .page-chapter-title'))
          continue
        const text = (node as Text).data.replace(/\s+/g, ' ').trim()
        if (text) return text.slice(0, 12)
      }
      return ''
    })
  })
  const drift = await page.evaluate(() => {
    const root = document.querySelector('.ProseMirror')!
    const sheet = document.querySelector('.writing-page') as HTMLElement
    const height = parseFloat(sheet.style.getPropertyValue('--page-height'))
    const margin = parseFloat(sheet.style.getPropertyValue('--page-margin'))
    const top = root.getBoundingClientRect().top
    return [...root.querySelectorAll<HTMLElement>('.page-gap')].map((gap, index) => {
      const fill = parseFloat(gap.style.getPropertyValue('--page-fill'))
      const gapSize = parseFloat(gap.style.getPropertyValue('--page-gap'))
      return (
        gap.getBoundingClientRect().top -
        top +
        fill +
        margin -
        ((index + 1) * height + index * gapSize)
      )
    })
  })
  return { count, starts, drift }
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
}

function wordStarts(file: Buffer): string[] {
  const xml = file.toString('utf8')
  const body = xml.slice(xml.indexOf('<w:document'), xml.indexOf('</w:document>'))
  const starts = body
    .split(/<w:pageBreakBefore\/>|<w:br w:type="page"\/>|<w:pPr><w:sectPr>/)
    .map((part) => {
      for (const match of part.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)) {
        const text = unescapeXml(match[1]).replace(/\s+/g, ' ').trim()
        if (text) return text.slice(0, 12)
      }
      return ''
    })
  for (let index = starts.length - 2; index >= 0; index -= 1) {
    if (!starts[index]) starts[index] = starts[index + 1]
  }
  return starts
}

function pdfPages(file: Buffer): number {
  return file.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0
}

test('exports keep the editor pages', async () => {
  const session = await launch()
  const { app, page } = session
  const out = join(temporary, 'out')
  mkdirSync(out)
  await app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      const options = args.at(-1) as { defaultPath: string }
      return { canceled: false, filePath: `${folder}/${options.defaultPath}` }
    }) as never
  }, out)
  const titles = ['Chapter 1', 'Chapter 2', 'Chapter 3']

  async function walk(): Promise<Recorded[]> {
    const recorded: Recorded[] = []
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    for (let index = 0; index < titles.length; index += 1) {
      await expect(textBox(page, titles[index])).toBeVisible()
      recorded.push(await recordPages(page))
      if (index < titles.length - 1) await page.getByRole('link', { name: 'Next' }).click()
    }
    return recorded
  }

  async function exportBoth(): Promise<void> {
    for (const format of ['pdf', 'docx']) {
      await page.getByRole('button', { name: 'Export', exact: true }).click()
      await page.getByRole('combobox', { name: 'Format' }).selectOption(format)
      await page.getByRole('button', { name: 'Choose where to save' }).click()
      await expect(page.getByRole('dialog')).toBeHidden({ timeout: 60_000 })
    }
  }

  function check(recorded: Recorded[]): void {
    const pdf = readFileSync(join(out, 'Tides.pdf'))
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pdfPages(pdf)).toBe(1 + recorded.reduce((total, chapter) => total + chapter.count, 0))
    const expected = [
      'Tides',
      ...recorded.flatMap((chapter, index) => [titles[index], ...chapter.starts])
    ]
    expect(wordStarts(readFileSync(join(out, 'Tides.docx')))).toEqual(expected)
  }

  let a4: Recorded[] = []

  await test.step('three chapters are written', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, 'Tides')
    for (let index = 0; index < 3; index += 1) {
      await page.getByRole('button', { name: 'New chapter' }).click()
    }
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await pasteHtml(page, lines(72, 'Alpha'))
    await page.keyboard.press('Control+s')
    await page.getByRole('link', { name: 'Next' }).click()
    await textBox(page, 'Chapter 2').click()
    await page.getByRole('button', { name: 'Right to left' }).click()
    await textBox(page, 'Chapter 2').click()
    await pasteHtml(page, lines(60, 'سطر hello'))
    await page.keyboard.press('Control+s')
    await page.getByRole('link', { name: 'Next' }).click()
    await textBox(page, 'Chapter 3').click()
    for (let index = 0; index < 28; index += 1) await page.keyboard.press('Enter')
    await page.keyboard.type('Edge')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.press('Enter')
    for (let index = 0; index < 40; index += 1) await page.keyboard.press('Enter')
    await page.keyboard.press('Control+Enter')
    await page.keyboard.type('After the break')
    await page.keyboard.press('Control+s')
    await expect.poll(() => savedText(page, 'Tides', 'Chapter 3')).toContain('After the break')
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
  })

  await test.step('the editor pages and the exports agree on A4', async () => {
    a4 = await walk()
    expect(a4.map((chapter) => chapter.count).every((count) => count >= 2)).toBe(true)
    expect(a4.flatMap((chapter) => chapter.drift).every((value) => Math.abs(value) < 4)).toBe(true)
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await exportBoth()
    check(a4)
    await page.getByRole('link', { name: 'Whole book' }).click()
    for (let index = 0; index < titles.length; index += 1) {
      const counts = page.locator('.book-chapter').nth(index).locator('.page-count')
      await expect(counts).toHaveText(`Page 1 of ${a4[index].count}`, { timeout: 30_000 })
    }
    await page.getByRole('link', { name: 'Back to outline' }).click()
    copyFileSync(join(out, 'Tides.pdf'), join(process.cwd(), 'test-results', 'pages-sample.pdf'))
    copyFileSync(join(out, 'Tides.docx'), join(process.cwd(), 'test-results', 'pages-sample.docx'))
  })

  await test.step('Letter pages change the count and the exports follow', async () => {
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: 'Edit Tides' }).click()
    await page.getByLabel('Page size').selectOption('letter')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: /^Tides/ }).click()
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    const letter = await walk()
    expect(letter.flatMap((chapter) => chapter.drift).every((value) => Math.abs(value) < 4)).toBe(
      true
    )
    expect(letter[0].count).toBeGreaterThan(a4[0].count)
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await exportBoth()
    check(letter)
  })

  await verifyAndClose(session)
})

test('finds, replaces and keeps the writer in view in both directions', async () => {
  const session = await launch()
  const { page } = session

  await test.step('a long chapter is prepared', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('sea and Sea')
    for (let line = 0; line < 40; line += 1) {
      await page.keyboard.press('Enter')
    }
    await page.keyboard.type('the sea')
  })

  await test.step('replace one and replace all can be undone', async () => {
    await page.keyboard.press('Control+f')
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill('sea')
    await expect(page.getByTestId('find-count')).toHaveText('1 / 3')
    await page.getByRole('textbox', { name: 'Replace with' }).fill('lake')
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('lake and Sea')
    await page.getByRole('button', { name: 'Replace all' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('the lake')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('the sea')
    await expect(textBox(page, 'Chapter 1')).toContainText('lake and Sea')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('sea and Sea')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('search')).toHaveCount(0)
  })

  const caretOffset = () =>
    page.evaluate(() => {
      const range = window.getSelection()!.getRangeAt(0)
      const node = range.startContainer
      const element = node instanceof Element ? node : node.parentElement!
      const box = element.getBoundingClientRect()
      return Math.abs((box.top + box.bottom) / 2 - window.innerHeight / 2)
    })

  await test.step('typewriter mode keeps the line in the middle', async () => {
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    await page.getByRole('button', { name: 'Typewriter mode' }).click()
    await textBox(page, 'Chapter 1').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.type('middle')
    await expect.poll(caretOffset).toBeLessThan(60)
    await textBox(page, 'Chapter 1').locator('p').first().click()
    await expect.poll(caretOffset).toBeLessThan(60)
  })

  await test.step('focus mode shows only the text until Escape', async () => {
    await page.getByRole('button', { name: 'Focus mode' }).click()
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeHidden()
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible()
  })

  await test.step('the tools work right to left', async () => {
    await page.getByRole('button', { name: 'Right to left' }).click()
    await page.getByRole('button', { name: 'Focus mode' }).click()
    await page.keyboard.type(' بحر بحر')
    await page.keyboard.press('Control+h')
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill('بحر')
    await expect(page.getByTestId('find-count')).toHaveText('1 / 2')
    await page.getByRole('textbox', { name: 'Replace with' }).fill('موج')
    await page.getByRole('button', { name: 'Replace all' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('موج موج')
    await expect.poll(caretOffset).toBeLessThan(60)
    await page.getByRole('button', { name: 'Leave focus mode' }).click()
  })

  await verifyAndClose(session)
})

test('reads the whole book and turns free writing into a chapter', async () => {
  const session = await launch()
  const { page } = session

  await test.step('two chapters are written', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The first tide')
    await page.getByRole('link', { name: 'Back to outline' }).click()
  })

  await test.step('the whole book reads and writes on one page', async () => {
    await page.getByRole('link', { name: 'Whole book' }).click()
    await expect(textBox(page, 'Chapter 1')).toContainText('The first tide')
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.type('The second tide')
    await expect(page.getByText('Words: 6')).toBeVisible()
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 2')).toContain('second tide')
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+A')
    await page.getByRole('button', { name: 'Bold' }).click()
    await expect(textBox(page, 'Chapter 1').locator('strong')).toHaveCount(1)
    await expect(textBox(page, 'Chapter 2').locator('strong')).toHaveCount(0)
    await shot(page, 'whole-book')
  })

  await test.step('free writing becomes the next chapter', async () => {
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Free writing' }).click()
    await textBox(page, 'Free writing').click()
    await page.keyboard.type('A loose thought')
    await shot(page, 'free-writing')
    await page.getByRole('button', { name: 'Make it a chapter' }).click()
    await expect(textBox(page, 'Chapter 3')).toContainText('A loose thought')
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Free writing' }).click()
    await expect(textBox(page, 'Free writing')).toHaveText('')
    await textBox(page, 'Free writing').click()
    await page.keyboard.type('Kept for later')
  })

  await verifyAndClose(session)
  const again = await launch()

  await test.step('the free page survives a restart', async () => {
    await again.page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.page.getByRole('link', { name: 'Free writing' }).click()
    await expect(textBox(again.page, 'Free writing')).toContainText('Kept for later')
  })

  await verifyAndClose(again)
})

function writingNumbers(page: Page) {
  return page.locator('.writing-numbers > span')
}

test('counts what is written today and never takes it back', async () => {
  const first = await launch()
  const { page } = first

  await test.step('a daily goal is set and a chapter is counted while typing', async () => {
    await expect(page.getByRole('heading', { name: 'No novels yet' })).toBeVisible()
    await page.keyboard.press('Control+Comma')
    await page.getByRole('textbox', { name: 'Daily word goal' }).fill('500')
    await page.getByRole('textbox', { name: 'Your name' }).focus()
    await page.keyboard.press('Control+Digit0')
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The sea was quiet')
    await expect(writingNumbers(page)).toHaveText([
      'Words: 4',
      'Characters: 17',
      'This session: 4',
      'Today: 4 of 500'
    ])
  })

  await test.step('deleting everything leaves the session and today', async () => {
    await page.keyboard.press('Control+A')
    await page.keyboard.press('Backspace')
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 1')).not.toContain('quiet')
    await expect(writingNumbers(page)).toHaveText([
      'Words: 0',
      'Characters: 0',
      'This session: 4',
      'Today: 4 of 500'
    ])
  })

  await test.step('vowel marks are not counted as characters', async () => {
    await page.keyboard.type('كَانَ')
    await expect(writingNumbers(page)).toHaveText([
      'Words: 1',
      'Characters: 3',
      'This session: 5',
      'Today: 5 of 500'
    ])
  })

  await test.step('free writing made into a chapter is counted once', async () => {
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Free writing' }).click()
    await textBox(page, 'Free writing').click()
    await page.keyboard.type('A loose thought')
    await expect(writingNumbers(page)).toHaveText([
      'Words: 3',
      'Characters: 15',
      'This session: 8',
      'Today: 8 of 500'
    ])
    await page.getByRole('button', { name: 'Make it a chapter' }).click()
    await expect(textBox(page, 'Chapter 2')).toContainText('A loose thought')
    await expect(writingNumbers(page)).toHaveText([
      'Words: 3',
      'Characters: 15',
      'This session: 8',
      'Today: 8 of 500'
    ])
  })

  await test.step('the whole book shows the session and today', async () => {
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Whole book' }).click()
    await expect(writingNumbers(page)).toHaveText(['This session: 8', 'Today: 8 of 500'])
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' again')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('today survives a restart and a new session starts, also in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.getByRole('link', { name: 'Write Chapter 2' }).click()
    await expect(writingNumbers(again)).toHaveText([
      'Words: 4',
      'Characters: 21',
      'This session: 0',
      'Today: 9 of 500'
    ])
    await shot(again, 'writing-numbers')
    await again.keyboard.press('Control+Comma')
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await again.keyboard.press('Control+Digit0')
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.locator('a[href$="/manuscript/book"]').click()
    const [zero, nine, goal] = await again.evaluate(() =>
      [0, 9, 500].map((value) => value.toLocaleString('ar'))
    )
    await expect(writingNumbers(again)).toHaveText([
      `هذه الجلسة: ${zero}`,
      `اليوم: ${nine} من ${goal}`
    ])
    await shot(again, 'writing-numbers-arabic')
  })

  await verifyAndClose(second)
})

test('keeps snapshots of a chapter and restores them without losing anything', async () => {
  const first = await launch()
  const { page } = first
  const panel = (target: Page) => target.getByRole('complementary', { name: 'Snapshots' })
  const entry = (target: Page, name: string) =>
    panel(target).getByRole('listitem').filter({ hasText: name })
  const confirm = async (target: Page, button: string) => {
    const dialog = target.getByRole('dialog')
    await dialog.getByRole('button', { name: button, exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  const text = (target: Page) => textBox(target, 'Chapter 1')

  await test.step('a snapshot is taken of words typed a moment ago', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await text(page).click()
    await page.keyboard.type('The calm harbour')
    await page.getByRole('button', { name: 'Snapshots', exact: true }).click()
    await panel(page).getByRole('textbox', { name: 'Snapshot name' }).fill('Calm')
    await panel(page).getByRole('button', { name: 'Take snapshot' }).click()
    await expect(entry(page, 'Calm')).toContainText('Words: 3')
  })

  await test.step('the changed text leaves the snapshot readable', async () => {
    await text(page).click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('A storm broke over everything')
    await entry(page, 'Calm').getByRole('button', { name: 'Preview' }).click()
    const preview = page.getByRole('dialog', { name: 'Calm' })
    await expect(preview.locator('.ProseMirror')).toHaveText('The calm harbour')
    await expect(preview.locator('.ProseMirror')).toHaveAttribute('contenteditable', 'false')
    await expect(preview.locator('.snapshot-text')).toHaveAttribute('dir', 'ltr')
    await expect(page.locator('style')).toHaveCount(0)
    await shot(page, 'snapshot-preview')
    await preview.getByRole('button', { name: 'Close', exact: true }).click()
  })

  await test.step('restoring keeps the newest words aside and counts nothing', async () => {
    await text(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' at night')
    await entry(page, 'Calm').getByRole('button', { name: 'Restore', exact: true }).click()
    await confirm(page, 'Restore')
    await expect(text(page)).toHaveText('The calm harbour')
    await expect(entry(page, 'Before restore')).toContainText('Words: 7')
    await expect(writingNumbers(page)).toContainText(['Words: 3'])
    expect(await savedText(page, STORY_TITLE, 'Chapter 1')).toContain('calm harbour')
    await shot(page, 'snapshots-panel')
  })

  await test.step('the restore is undone', async () => {
    await panel(page).getByRole('button', { name: 'Undo restore' }).click()
    await confirm(page, 'Undo restore')
    await expect(text(page)).toHaveText('A storm broke over everything at night')
    await expect(panel(page).getByRole('button', { name: 'Undo restore' })).toHaveCount(0)
  })

  await test.step('the free writing page keeps and restores snapshots of its own', async () => {
    const loose = textBox(page, 'Free writing')
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Free writing' }).click()
    await loose.click()
    const lines = Array.from({ length: 80 }, (_, line) => `<p>Loose line ${line + 1}</p>`)
    await pasteHtml(page, lines.join(''))
    await page.getByRole('button', { name: 'Snapshots', exact: true }).click()
    await expect(panel(page).getByRole('listitem')).toHaveCount(0)
    await panel(page).getByRole('textbox', { name: 'Snapshot name' }).fill('Loose')
    await panel(page).getByRole('button', { name: 'Take snapshot' }).click()
    await entry(page, 'Loose').getByRole('button', { name: 'Preview' }).click()
    const preview = page.getByRole('dialog', { name: 'Loose' })
    await expect(preview.locator('.ProseMirror')).toContainText('Loose line 80')
    await expect(preview.getByRole('heading', { name: 'Loose' })).toBeInViewport()
    await expect(preview.getByText('Loose line 1', { exact: true })).toBeInViewport()
    expect(await preview.evaluate((dialog) => dialog.scrollTop)).toBe(0)
    await preview.getByRole('button', { name: 'Close', exact: true }).click()
    await loose.click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('Something else')
    await entry(page, 'Loose').getByRole('button', { name: 'Restore', exact: true }).click()
    await confirm(page, 'Restore')
    await expect(loose).toContainText('Loose line 80')
    await expect(loose).not.toContainText('Something else')
    await expect(entry(page, 'Before restore')).toContainText('Words: 2')
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await page.getByRole('button', { name: 'Snapshots', exact: true }).click()
    await expect(entry(page, 'Loose')).toHaveCount(0)
  })

  await test.step('a restore right after typing survives closing the window', async () => {
    await text(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' again')
    await entry(page, 'Calm').getByRole('button', { name: 'Restore', exact: true }).click()
    await confirm(page, 'Restore')
    await expect(text(page)).toHaveText('The calm harbour')
    await text(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' at dawn')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('text and snapshots survive a restart, and one is deleted', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.getByRole('link', { name: 'Write Chapter 1' }).click()
    await expect(text(again)).toHaveText('The calm harbour at dawn')
    await again.getByRole('button', { name: 'Snapshots', exact: true }).click()
    await expect(panel(again).getByRole('listitem')).toHaveCount(4)
    await entry(again, 'Before restore')
      .first()
      .getByRole('button', { name: 'Restore', exact: true })
      .click()
    await confirm(again, 'Restore')
    await expect(text(again)).toHaveText('A storm broke over everything at night again')
    await entry(again, 'Calm').getByRole('button', { name: 'Delete' }).click()
    await confirm(again, 'Delete')
    await expect(entry(again, 'Calm')).toHaveCount(0)
    await expect(panel(again).getByRole('listitem')).toHaveCount(4)
  })

  await test.step('the panel also reads right to left in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: 'Right to left' }).click()
    await again.keyboard.press('Control+Comma')
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await again.keyboard.press('Control+Digit0')
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again
      .locator('a[href*="/manuscript/"]:not([href$="/book"]):not([href$="/free"])')
      .first()
      .click()
    await again.getByRole('button', { name: 'اللقطات', exact: true }).click()
    const list = again.getByRole('complementary', { name: 'اللقطات' })
    await expect(list.getByRole('listitem')).toHaveCount(4)
    await list.getByRole('button', { name: 'معاينة' }).first().click()
    await expect(again.locator('.snapshot-text')).toHaveAttribute('dir', 'rtl')
    await shot(again, 'snapshots-arabic')
    await again.getByRole('dialog').getByRole('button', { name: 'إغلاق', exact: true }).click()
  })

  await verifyAndClose(second)
})

test('measures readability and marks overused words without touching the text', async () => {
  const first = await launch()
  const { page } = first
  const readability = page.getByRole('complementary', { name: 'Readability' })
  const overused = page.getByRole('complementary', { name: 'Overused words' })
  const measure = (label: string) =>
    readability
      .locator('.measures > div', { has: page.getByText(label, { exact: true }) })
      .locator('dd')
  const marks = (target: Page) => target.locator('.overused-word')
  const stamp = () =>
    page.evaluate(async (title) => {
      const { writer } = window as unknown as {
        writer: {
          projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
          manuscript: {
            list(id: string): Promise<{ value: { title: string; updatedAt: string }[] }>
          }
        }
      }
      const project = (await writer.projects.list()).value.find((entry) => entry.title === title)!
      const items = (await writer.manuscript.list(project.id)).value
      return items.map((item) => item.updatedAt).join()
    }, STORY_TITLE)

  await test.step('a chapter in each language is written', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 2' }).click()
    await page.getByRole('button', { name: 'Right to left' }).click()
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.type('البَحْرُ هادئ. البحر البحر البحر البحر البحـر')
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 2')).toContain('البحـر')
    await page.getByRole('link', { name: 'Previous' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The harbour slept. The harbour woke. harbour harbour harbour harbour')
    await expect
      .poll(() => savedText(page, STORY_TITLE, 'Chapter 1'))
      .toContain('harbour harbour harbour harbour')
  })

  await test.step('readability is measured and follows the typing', async () => {
    await page.getByRole('button', { name: 'Readability', exact: true }).click()
    await expect(measure('Sentences')).toHaveText('3')
    await expect(measure('Words in longest sentence')).toHaveText('4')
    await expect(measure('Reading ease')).toHaveText('68.1 · standard')
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type('. Then it rained.')
    await expect(measure('Sentences')).toHaveText('4')
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 1')).toContain('rained')
    await shot(page, 'readability-panel')
  })

  await test.step('overused words are highlighted and nothing is saved for it', async () => {
    const before = await stamp()
    const body = await savedText(page, STORY_TITLE, 'Chapter 1')
    await page.getByRole('button', { name: 'Overused words', exact: true }).click()
    await expect(readability).toHaveCount(0)
    await expect(overused.getByRole('listitem')).toHaveText([/^harbour6$/])
    await expect(marks(page)).toHaveCount(6)
    await expect(marks(page).first()).toHaveAttribute('title', 'Used 6 times')
    await expect(marks(page).first()).toHaveCSS('text-decoration-line', 'underline')
    await shot(page, 'overused-words')
    await overused.getByRole('button', { name: 'Raise the limit' }).click()
    await expect(overused).toContainText('No overused words.')
    await expect(marks(page)).toHaveCount(0)
    await overused.getByRole('button', { name: 'Lower the limit' }).click()
    await overused.getByRole('button', { name: 'Lower the limit' }).click()
    await expect(overused.getByRole('status')).toHaveText('4')
    await expect(marks(page)).toHaveCount(6)
    await expect(page.locator('.ProseMirror [style]:not(.page-gap):not(.page-last)')).toHaveCount(0)
    await expect(page.locator('style')).toHaveCount(0)
    await page.waitForTimeout(2000)
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    expect(await stamp()).toBe(before)
    expect(await savedText(page, STORY_TITLE, 'Chapter 1')).toBe(body)
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('the panel and limit are remembered, also in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.getByRole('link', { name: 'Write Chapter 1' }).click()
    const panel = again.getByRole('complementary', { name: 'Overused words' })
    await expect(panel.getByRole('status')).toHaveText('4')
    await expect(marks(again)).toHaveCount(6)
    await again.keyboard.press('Control+Comma')
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await again.keyboard.press('Control+Digit0')
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again
      .locator('a[href*="/manuscript/"]:not([href$="/book"]):not([href$="/free"])')
      .nth(1)
      .click()
    const [four, six] = await again.evaluate(() =>
      [4, 6].map((value) => value.toLocaleString('ar'))
    )
    const list = again.getByRole('complementary', { name: 'الكلمات المكررة' })
    await expect(list.getByRole('status')).toHaveText(four)
    await expect(list.getByRole('listitem')).toHaveText([`البحر${six}`])
    await expect(marks(again)).toHaveCount(6)
    await expect(marks(again).first()).toHaveText('البَحْرُ')
    await shot(again, 'overused-words-arabic')
    await again.getByRole('button', { name: 'سهولة القراءة', exact: true }).click()
    const measures = again.getByRole('complementary', { name: 'سهولة القراءة' })
    await expect(measures).toContainText('مؤشر LIX')
    await expect(measures).toContainText('الحركات في كل 100 كلمة')
    await expect(marks(again)).toHaveCount(0)
    await shot(again, 'readability-arabic')
  })

  await verifyAndClose(second)
})

function savedPlan(page: Page, title: string): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    interface Entry {
      id: string
      typeKey: string
      parentId: string | null
      title: string
      heading: string
    }
    const { writer } = window as unknown as {
      writer: {
        projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
        manuscript: { list(id: string): Promise<{ value: Entry[] }> }
      }
    }
    const project = (await writer.projects.list()).value.find((entry) => entry.title === wanted)
    if (!project) return []
    const items = (await writer.manuscript.list(project.id)).value
    return items.map((item) => {
      const parent = items.find((other) => other.id === item.parentId)
      return `${item.typeKey}:${parent ? `${parent.title}/` : ''}${item.heading || item.title}`
    })
  }, title)
}

function savedSpot(page: Page, title: string, itemTitle: string): Promise<(number | null)[]> {
  return page.evaluate(
    async ([wanted, card]) => {
      interface Entry {
        heading: string
        boardX: number | null
        boardY: number | null
      }
      const { writer } = window as unknown as {
        writer: {
          projects: { list(): Promise<{ value: { id: string; title: string }[] }> }
          manuscript: { list(id: string): Promise<{ value: Entry[] }> }
        }
      }
      const project = (await writer.projects.list()).value.find((entry) => entry.title === wanted)!
      const found = (await writer.manuscript.list(project.id)).value.find(
        (entry) => entry.heading === card
      )!
      return [found.boardX, found.boardY]
    },
    [title, itemTitle]
  )
}

test('finds and runs everything from the keyboard in both languages', async () => {
  test.slow()
  const session = await launch()
  const { page } = session
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  const heading = (name: string) => page.getByRole('heading', { name, exact: true })
  const chapter = textBox(page, 'Chapter 1')
  const run = async (query: string) => {
    await page.keyboard.press('Control+KeyK')
    await expect(palette).toBeVisible()
    await page.keyboard.type(query)
    await expect(palette.getByRole('option').first()).toContainText(query)
    await page.keyboard.press('Enter')
    await expect(palette).toBeHidden()
  }

  await test.step('pages, settings and the library have keys', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await expect(heading('Manuscript')).toBeVisible()
    await page.keyboard.press('Control+Digit3')
    await expect(heading('Scenario')).toBeVisible()
    await page.keyboard.press('Control+Digit1')
    await expect(heading('Manuscript')).toBeVisible()
    await page.keyboard.press('Control+Comma')
    await expect(heading('Settings')).toBeVisible()
    await page.keyboard.press('Control+Digit0')
    await expect(heading('Library')).toBeVisible()
    await page.keyboard.press('Control+KeyN')
    await expect(page.getByRole('dialog', { name: 'What are you creating?' })).toBeVisible()
    await page.keyboard.press('Escape')
    await run(STORY_TITLE)
    await expect(heading('Manuscript')).toBeVisible()
  })

  await test.step('a new chapter is ready to type in, with the writing keys', async () => {
    await page.keyboard.press('Control+KeyN')
    await expect(chapter).toBeFocused()
    await page.keyboard.type('Why?')
    await expect(list).toBeHidden()
    await page.keyboard.press('Control+KeyA')
    for (const [key, mark] of [
      ['KeyB', 'strong'],
      ['KeyI', 'em'],
      ['KeyU', 'u']
    ]) {
      await page.keyboard.press(`Control+${key}`)
      await expect(chapter.locator(mark)).toHaveCount(1)
    }
    await page.keyboard.press('Control+KeyZ')
    await expect(chapter.locator('u')).toHaveCount(0)
    await page.keyboard.press('Control+KeyY')
    await expect(chapter.locator('u')).toHaveCount(1)
    await page.keyboard.press('Control+KeyF')
    const find = page.getByRole('textbox', { name: 'Find', exact: true })
    await expect(find).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(find).toBeHidden()
    await page.keyboard.press('Control+KeyS')
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 1')).toContain('Why?')
    await page.keyboard.press('Control+Slash')
    await expect(list).toBeVisible()
    await shot(page, 'shortcuts')
    await page.keyboard.press('Escape')
    await expect(chapter).toBeFocused()
  })

  await test.step('cards are made and found from the palette', async () => {
    await run('Add scene card')
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 1' })).toBeFocused()
    await page.keyboard.type('The harbour burns')
    await run('Add event card')
    await expect(page.getByRole('textbox', { name: 'Event 1, point 1' })).toBeFocused()
    const title = page.getByRole('textbox', { name: 'Title of event 1' })
    await title.fill('The storm')
    await page.locator('label[title="Free board"]').click()
    await run('Chapter 1')
    await expect(chapter).toBeFocused()
    await run('The storm')
    await expect(title).toBeFocused()
    await page.getByRole('button', { name: /^Move event 1 on the board/ }).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Control+KeyK')
    await expect(palette).toBeVisible()
    await shot(page, 'palette')
    await page.keyboard.press('Control+KeyK')
    await expect(palette).toBeHidden()
  })

  await test.step('the same works in Arabic and in the dark', async () => {
    await run('Switch between light and dark')
    await run('Switch language')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await page.keyboard.press('Control+KeyK')
    const arabic = page.getByRole('dialog', { name: 'لوحة الأوامر' })
    await expect(arabic).toBeVisible()
    await shot(page, 'palette-arabic-dark')
    await page.keyboard.type('الذهاب إلى المكتبة')
    await page.keyboard.press('Enter')
    await expect(heading('المكتبة')).toBeVisible()
    await page.keyboard.press('Shift+Slash')
    await expect(page.getByRole('dialog', { name: 'اختصارات لوحة المفاتيح' })).toBeVisible()
    await shot(page, 'shortcuts-arabic-dark')
    await page.keyboard.press('Escape')
  })

  await verifyAndClose(session)
})

async function openScenario(page: Page) {
  await openMenu(page)
  await page.getByRole('link', { name: 'Scenario', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Scenario', exact: true })).toBeVisible()
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
  if (await menu.isVisible()) await closeMenu(page)
}

test('plans a scenario with event and scene cards, apart from the chapters', async () => {
  test.slow()
  const first = await launch()
  const { page } = first
  const card = (name: string) => page.getByRole('listitem', { name, exact: true })

  await test.step('event cards form a numbered timeline', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openScenario(page)
    for (const [index, title] of ['The storm', 'The letter', 'The boat'].entries()) {
      await page.getByRole('button', { name: 'Add event' }).click()
      await expect(page.getByRole('textbox', { name: `Event ${index + 1}, point 1` })).toBeFocused()
      await page.keyboard.type(`${title} happens`)
      await page.getByRole('textbox', { name: `Title of event ${index + 1}` }).fill(title)
    }
    await page.getByRole('combobox', { name: 'Colour of event 1' }).selectOption('blue')
    const held = (await card('Event 2').getByText('Event 2', { exact: true }).boundingBox())!
    const goal = (await card('Event 1').boundingBox())!
    await page.mouse.move(held.x + 5, held.y + 5)
    await page.mouse.down()
    await page.mouse.move(goal.x + 200, goal.y + 20, { steps: 3 })
    await expect(page.locator('.drag-float')).toContainText('Event 2')
    await expect(page.getByRole('textbox', { name: 'Title of event 1' })).toHaveValue('The letter')
    await expect(card('Event 1')).toHaveAttribute('data-lifted', 'true')
    expect(await savedPlan(page, STORY_TITLE)).toEqual([
      'event:The storm',
      'event:The letter',
      'event:The boat'
    ])
    await shot(page, 'events-carrying')
    await page.keyboard.press('Escape')
    await expect(page.locator('.drag-float')).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'Title of event 1' })).toHaveValue('The storm')
    await page.mouse.up()
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
    await page.mouse.move(held.x + 5, held.y + 5)
    await page.mouse.down()
    await page.mouse.move(goal.x + 200, goal.y + 20, { steps: 3 })
    await page.mouse.up()
    await expect
      .poll(() => savedPlan(page, STORY_TITLE))
      .toEqual(['event:The letter', 'event:The storm', 'event:The boat'])
    await shot(page, 'events-sequence')
  })

  await test.step('cards move freely on the board without changing the sequence', async () => {
    await page.getByRole('radio', { name: 'Free board' }).check({ force: true })
    await expect.poll(() => savedSpot(page, STORY_TITLE, 'The letter')).toEqual([0, 0])
    const handle = page.getByRole('button', { name: /^Move event 1 on the board/ })
    const box = (await card('Event 1').getByText('Event 1', { exact: true }).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 300, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => savedSpot(page, STORY_TITLE, 'The letter')).toEqual([120, 300])
    await handle.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => savedSpot(page, STORY_TITLE, 'The letter')).toEqual([140, 320])
    expect(await savedPlan(page, STORY_TITLE)).toEqual([
      'event:The letter',
      'event:The storm',
      'event:The boat'
    ])
    const moved = (await card('Event 1').boundingBox())!
    const still = (await card('Event 2').boundingBox())!
    expect(moved.y).toBeGreaterThan(still.y)
    await shot(page, 'events-board')
    const usual = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    await page.setViewportSize({ width: 2560, height: 1360 })
    await expect.poll(() => rootSize(page)).toBe('19px')
    const second = (await card('Event 2').boundingBox())!
    const third = (await card('Event 3').boundingBox())!
    expect(second.x + second.width).toBeLessThanOrEqual(third.x)
    const drag = async (across: number) => {
      const from = (await card('Event 1').getByText('Event 1', { exact: true }).boundingBox())!
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(from.x + from.width / 2 + across, from.y + from.height / 2, {
        steps: 4
      })
      await page.mouse.up()
    }
    await drag(190)
    await expect.poll(() => savedSpot(page, STORY_TITLE, 'The letter')).toEqual([300, 320])
    await drag(-190)
    await expect.poll(() => savedSpot(page, STORY_TITLE, 'The letter')).toEqual([140, 320])
    await shot(page, 'events-board-wide')
    await page.setViewportSize(usual)
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'events-board-dark')
    await page.emulateMedia({ colorScheme: 'light' })
  })

  const grouped = ['event:The letter', 'scenegroup:Opening', 'event:The storm', 'event:The boat']

  await test.step('scenes are planned and grouped under chapter labels', async () => {
    await page.getByRole('link', { name: 'Scenes', exact: true }).click()
    await expect(page.getByRole('searchbox', { name: 'Search scene cards' })).toBeVisible()
    for (const [index, title] of ['The pier', 'The cabin', 'The wreck'].entries()) {
      await page.getByRole('button', { name: 'Add scene', exact: true }).click()
      await expect(page.getByRole('textbox', { name: `Scene ${index + 1}, point 1` })).toBeFocused()
      await page.keyboard.type(`${title} point`)
      await page.getByRole('textbox', { name: `Title of scene ${index + 1}` }).fill(title)
    }
    await card('Scene 1').getByRole('textbox', { name: 'Characters' }).fill('Mara')
    await card('Scene 1').getByRole('combobox', { name: 'Status of scene 1' }).selectOption('ready')
    await page.getByRole('checkbox', { name: 'Select scene 1' }).check()
    await page.getByRole('checkbox', { name: 'Select scene 2' }).check()
    await page.getByRole('button', { name: 'Group as chapter' }).click()
    const label = page.getByRole('textbox', { name: 'Chapter label', exact: true })
    await expect(label).toBeFocused()
    await label.fill('Opening')
    await expect(page.getByRole('region', { name: 'Opening' })).toBeVisible()
    await page.getByRole('button', { name: 'Add chapter label' }).click()
    await expect(
      page.getByRole('textbox', { name: 'Chapter label', exact: true }).last()
    ).toBeFocused()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('Ending')
    await expect(page.getByRole('region', { name: 'Ending' })).toBeVisible()
    const scroll = () =>
      page.evaluate(() => {
        let at = document.querySelector('.plan')!.parentElement
        while (at && at.scrollTop === 0 && at.scrollHeight <= at.clientHeight) at = at.parentElement
        return (at ?? document.scrollingElement!).scrollTop
      })
    await page.getByRole('searchbox', { name: 'Search scene cards' }).scrollIntoViewIfNeeded()
    const top = (await card('Scene 1').getByText('Scene 1', { exact: true }).boundingBox())!
    const from = await scroll()
    await page.mouse.move(top.x + 5, top.y + 5)
    await page.mouse.down()
    await page.mouse.move(top.x + 60, (await page.evaluate(() => innerHeight)) - 10, { steps: 3 })
    await expect.poll(scroll).toBeGreaterThan(from + 200)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    const number = card('Scene 3').getByText('Scene 3', { exact: true })
    const intoEnding = page.getByRole('region', { name: 'Ending' }).locator('[data-head]')
    await number.dragTo(intoEnding)
    await expect
      .poll(() => savedPlan(page, STORY_TITLE))
      .toEqual(expect.arrayContaining(['scene:Ending/The wreck']))
    const grip = (await number.boundingBox())!
    await page.mouse.move(grip.x + 5, grip.y + 5)
    await page.mouse.down()
    await page.mouse.move(grip.x + 40, grip.y + 40, { steps: 2 })
    const strip = page.getByText('Drop here to move to the end')
    await expect(strip).toBeVisible()
    await shot(page, 'scenes-dragging')
    const landing = (await strip.boundingBox())!
    await page.mouse.move(landing.x + 200, landing.y + landing.height / 2, { steps: 2 })
    await shot(page, 'scenes-carrying')
    await page.mouse.up()
    await expect
      .poll(() => savedPlan(page, STORY_TITLE))
      .toEqual(expect.arrayContaining(['scene:The wreck']))
    await expect(strip).toHaveCount(0)
    await card('Scene 3').getByText('Scene 3', { exact: true }).dragTo(intoEnding)
    await expect
      .poll(() => savedPlan(page, STORY_TITLE))
      .toEqual(expect.arrayContaining(['scene:Ending/The wreck']))
    await page.getByRole('combobox', { name: 'Colour of label Opening' }).selectOption('blue')
    await page.getByRole('combobox', { name: 'Colour of label Ending' }).selectOption('amber')
    const ordered = await savedPlan(page, STORY_TITLE)
    const wreck = page.getByRole('textbox', { name: 'Title of scene 3' })
    await wreck.scrollIntoViewIfNeeded()
    const heading = (await wreck.boundingBox())!
    await page.mouse.move(heading.x + 12, heading.y + heading.height / 2)
    await page.mouse.down()
    await page.mouse.move(heading.x + 80, heading.y + heading.height / 2, { steps: 6 })
    await page.mouse.up()
    expect(
      await page.evaluate(() => {
        const field = document.activeElement as HTMLInputElement
        return field.value.slice(field.selectionStart!, field.selectionEnd!).length
      })
    ).toBeGreaterThan(0)
    expect(await savedPlan(page, STORY_TITLE)).toEqual(ordered)
    await expect(
      page
        .getByRole('region', { name: 'Ending' })
        .getByRole('listitem', { name: 'Scene 3', exact: true })
    ).toBeVisible()
    await expect
      .poll(() => savedPlan(page, STORY_TITLE))
      .toEqual(expect.arrayContaining(['scene:Opening/The pier', 'scene:Ending/The wreck']))
    await shot(page, 'scenes-board')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'scenes-board-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.getByRole('searchbox', { name: 'Search scene cards' }).fill('mara')
    const results = page.getByRole('list', { name: 'Matching cards' })
    await expect(results.getByRole('button')).toHaveCount(1)
    await results.getByRole('button').click()
    await expect(page.getByRole('textbox', { name: 'Title of scene 1' })).toBeFocused()
  })

  await test.step('the chapters page stays about writing', async () => {
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await expect(page.getByRole('button', { name: 'New chapter' })).toBeVisible()
    await expect(page.getByText(/scene/i)).toHaveCount(0)
  })

  const before = await savedPlan(page, STORY_TITLE)
  expect(before).toEqual(expect.arrayContaining(grouped))
  await verifyAndClose(first)
  const second = await launch()

  await test.step('the scenario survives a restart, also in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await openScenario(again)
    await expect(again.getByRole('radio', { name: 'Free board' })).toBeChecked()
    expect(await savedPlan(again, STORY_TITLE)).toEqual(before)
    expect(await savedSpot(again, STORY_TITLE, 'The letter')).toEqual([140, 320])
    await again.getByRole('button', { name: 'العربية' }).click()
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    const letter = (await again
      .getByRole('listitem', { name: 'حدث 1', exact: true })
      .boundingBox())!
    const storm = (await again.getByRole('listitem', { name: 'حدث 2', exact: true }).boundingBox())!
    expect(letter.x).toBeGreaterThan(0)
    expect(storm.x).toBeGreaterThan(0)
    await shot(again, 'events-board-arabic')
    await again.getByRole('link', { name: 'المشاهد', exact: true }).click()
    await expect(again.getByRole('region', { name: 'Opening' })).toHaveAttribute(
      'data-colour',
      'blue'
    )
    await shot(again, 'scenes-board-arabic')
  })

  await verifyAndClose(second)
})

test('plans structure, plot threads and a story timeline and keeps them', async () => {
  const first = await launch()
  const { page } = first
  const tab = (target: Page, name: string) => target.getByRole('link', { name, exact: true })

  await test.step('two scene cards to plan with', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openScenario(page)
    await tab(page, 'Scenes').click()
    for (const [index, title] of ['Landing', 'Storm'].entries()) {
      await page.getByRole('button', { name: 'Add scene' }).click()
      await page.getByRole('textbox', { name: `Title of scene ${index + 1}` }).fill(title)
    }
  })

  await test.step('a template adds beats and a scene is linked to one', async () => {
    await tab(page, 'Structure').click()
    await page.getByRole('button', { name: 'Add beats' }).click()
    await page
      .getByRole('combobox', { name: 'Link a chapter or scene to Climax' })
      .selectOption({ label: 'Scene 2: Storm' })
    await expect(
      page.getByRole('button', { name: 'Unlink Scene 2: Storm from Climax' })
    ).toBeVisible()
    await shot(page, 'structure')
  })

  await test.step('a thread is ticked across the scenes', async () => {
    await tab(page, 'Threads').click()
    await page.getByRole('textbox', { name: 'New thread name' }).fill('Love')
    await page.keyboard.press('Enter')
    const love = page.getByRole('checkbox', { name: 'Scene 2: Storm is in Love' })
    await love.click()
    await expect(love).toBeChecked()
    await shot(page, 'threads')
  })

  await test.step('story order differs from reading order', async () => {
    await tab(page, 'Story timeline').click()
    await page.getByRole('button', { name: 'Place all in reading order' }).click()
    await page.getByRole('button', { name: 'Move Scene 2: Storm earlier' }).click()
    await page.getByRole('textbox', { name: 'Story time of Scene 2: Storm' }).fill('Day one')
    await shot(page, 'story-timeline')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('the plan survives a restart, also in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await openScenario(again)
    await tab(again, 'Story timeline').click()
    const placed = again.getByRole('list', { name: 'In story order' }).getByRole('textbox')
    await expect(placed.first()).toHaveAccessibleName('Story time of Scene 2: Storm')
    await expect(placed.first()).toHaveValue('Day one')
    await tab(again, 'Threads').click()
    await expect(again.getByRole('checkbox', { name: 'Scene 2: Storm is in Love' })).toBeChecked()
    await again.getByRole('button', { name: 'العربية' }).click()
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    await tab(again, 'البنية').click()
    await expect(again.getByRole('textbox', { name: 'اسم المحطة Climax' })).toBeVisible()
    await shot(again, 'structure-arabic')
  })

  await verifyAndClose(second)
})

test('arranges ideas on a board, turns one into a chapter', async () => {
  const first = await launch()
  const { page } = first
  const handle = (target: Page) =>
    target.getByRole('button', { name: 'Move idea: A lighthouse that counts ships' })

  await test.step('two ideas reach the board', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openMenu(page)
    await page.getByRole('link', { name: 'Ideas', exact: true }).click()
    await page.getByRole('button', { name: 'New idea' }).click()
    await page.keyboard.type('A lighthouse that counts ships')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'New idea' }).click()
    await page.keyboard.type('A map of the tides')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'New idea' }).click()
    await page.keyboard.type(
      'The keeper writes down every ship that passes, and one night the count is wrong. Nobody believes the ledger until the harbour finds an empty boat tied to the pier, still warm, with a page torn from the same book inside it.'
    )
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Prompts' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Board', exact: true }).click()
    await expect(page.getByRole('article')).toHaveCount(3)
    const clipped = await page
      .locator('.board-card')
      .evaluateAll(
        (cards) => cards.filter((card) => card.scrollHeight > card.clientHeight + 1).length
      )
    expect(clipped).toBe(0)
  })

  await test.step('a card moves, takes a colour and a group, and becomes a chapter', async () => {
    await handle(page).focus()
    await page.keyboard.press('ArrowDown')
    await page
      .getByRole('combobox', { name: 'Colour of idea: A lighthouse that counts ships' })
      .selectOption('blue')
    await page
      .getByRole('textbox', { name: 'Group of idea: A lighthouse that counts ships' })
      .fill('Sea')
    await page.keyboard.press('Enter')
    await page
      .getByRole('combobox', { name: 'Turn idea into: A lighthouse that counts ships' })
      .selectOption('chapter')
    await expect(page.getByRole('link', { name: 'Open the chapter' })).toBeVisible()
    await page
      .getByRole('combobox', { name: 'Connect idea: A map of the tides' })
      .selectOption({ index: 1 })
    await page.mouse.move(0, 0)
    await page.locator(':focus').evaluate((element) => (element as HTMLElement).blur())
    const chip = await page.locator('.board-links button').first().boundingBox()
    expect(chip!.height).toBeLessThanOrEqual(34)
    expect(chip!.width).toBeGreaterThan(60)
    await shot(page, 'idea-board')
    await page.getByRole('button', { name: 'A map of the tides', exact: true }).hover()
    await shot(page, 'idea-board-hover')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'idea-board-dark')
    await page.emulateMedia({ colorScheme: 'light' })
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('the board survives a restart, also in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await openMenu(again)
    await again.getByRole('link', { name: 'Ideas', exact: true }).click()
    await again.getByRole('button', { name: 'Board', exact: true }).click()
    await expect(
      again.getByRole('textbox', { name: 'Group of idea: A lighthouse that counts ships' })
    ).toHaveValue('Sea')
    await again.getByRole('link', { name: 'Open the chapter' }).click()
    await expect(textBox(again, 'A lighthouse that counts ships')).toContainText(
      'A lighthouse that counts ships'
    )
    await openMenu(again)
    await again.getByRole('link', { name: 'Ideas', exact: true }).click()
    await again.getByRole('button', { name: 'Board', exact: true }).click()
    await again.getByRole('button', { name: 'العربية' }).click()
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(again.getByRole('article')).toHaveCount(3)
    await shot(again, 'idea-board-arabic')
    await again.emulateMedia({ colorScheme: 'dark' })
    await shot(again, 'idea-board-arabic-dark')
  })

  await verifyAndClose(second)
})

test('shows goals, the year of writing and the chapters of today', async () => {
  const session = await launch()
  const { page } = session

  await test.step('a written chapter appears on the goals page', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: 'Write the first chapter' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The sea kept its own counsel tonight')
    await page.keyboard.press('Control+s')
    await openMenu(page)
    await page.getByRole('button', { name: 'Customize' }).click()
    await page.getByRole('button', { name: 'Add Writing goals' }).click()
    await page.getByRole('link', { name: 'Writing goals', exact: true }).click()
    await expect(page.getByText('Current streak (days): 1')).toBeVisible()
    await page.getByRole('button', { name: /: 7 words$/ }).click()
    await expect(page.getByRole('link', { name: 'Chapter 1', exact: true })).toBeVisible()
    await shot(page, 'goals')
  })

  await test.step('the page reads right to left in Arabic', async () => {
    await page.getByRole('button', { name: 'العربية' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await shot(page, 'goals-arabic')
  })

  await verifyAndClose(session)
})

test('exports a novel to PDF, Word, Markdown and a backup file and imports it', async () => {
  const session = await launch()
  const { app, page } = session
  const out = join(temporary, 'out')
  mkdirSync(out)
  await app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      const options = args.at(-1) as { defaultPath: string }
      return { canceled: false, filePath: `${folder}/${options.defaultPath}` }
    }) as never
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      const options = args.at(-1) as { properties: string[] }
      const picked = options.properties.includes('openDirectory')
        ? folder
        : `${folder}/${'Tides'}.twnovel`
      return { canceled: false, filePaths: [picked] }
    }) as never
  }, out)

  await test.step('a chapter is written', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, 'Tides')
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: 'Write the first chapter' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The sea kept its own counsel. البحر يحفظ السر')
    await page.keyboard.press('Control+s')
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
  })

  await test.step('every format is written to disk', async () => {
    for (const format of ['pdf', 'docx', 'markdown', 'backup']) {
      await page.getByRole('button', { name: 'Export', exact: true }).click()
      await page.getByRole('combobox', { name: 'Format' }).selectOption(format)
      await page.getByRole('button', { name: 'Choose where to save' }).click()
      await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 })
    }
    expect(readFileSync(join(out, 'Tides.pdf')).subarray(0, 4).toString()).toBe('%PDF')
    expect(readFileSync(join(out, 'Tides.docx')).subarray(0, 2).toString()).toBe('PK')
    expect(readFileSync(join(out, 'Tides', '01 - Chapter 1.md'), 'utf8')).toContain('The sea')
    copyFileSync(join(out, 'Tides.pdf'), join(process.cwd(), 'test-results', 'export-sample.pdf'))
  })

  await test.step('a chapter exports on its own from its row and from the editor', async () => {
    const save = async (format: string) => {
      await page.getByRole('combobox', { name: 'Format' }).selectOption(format)
      await page.getByRole('button', { name: 'Choose where to save' }).click()
      await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 })
    }
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 2' }).click()
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.type('Harbour lights went out')
    await page.keyboard.press('Control+s')
    await expect.poll(() => savedText(page, 'Tides', 'Chapter 2')).toContain('Harbour')
    for (const format of ['markdown', 'pdf']) {
      await page.getByRole('button', { name: 'Export Chapter 2' }).click()
      await save(format)
    }
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await page.getByRole('button', { name: 'Export Chapter 1' }).click()
    await save('docx')

    expect(readdirSync(join(out, 'Chapter 2'))).toEqual(['01 - Chapter 2.md'])
    const markdown = readFileSync(join(out, 'Chapter 2', '01 - Chapter 2.md'), 'utf8')
    expect(markdown).toContain('Harbour')
    expect(markdown).not.toContain('The sea')
    expect(pdfPages(readFileSync(join(out, 'Chapter 2.pdf')))).toBe(1)
    const word = wordStarts(readFileSync(join(out, 'Chapter 1.docx'))).join(' ')
    expect(word).toContain('Chapter 1')
    expect(word).not.toContain('Chapter 2')
    expect(word).not.toContain('Tides')
  })

  await test.step('the backup file imports as a second novel', async () => {
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await page.getByRole('button', { name: 'Import a novel file' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Tides' })).toHaveCount(2)
  })

  await verifyAndClose(session)
})

test('copies an audio file in, plays it across pages and keeps playlists', async () => {
  const session = await launch()
  const { app, page } = session
  const song = join(temporary, 'Rain.wav')
  const samples = 8000 * 60
  const wave = Buffer.alloc(44 + samples)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(36 + samples, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(8000, 24)
  wave.writeUInt32LE(8000, 28)
  wave.writeUInt16LE(1, 32)
  wave.writeUInt16LE(8, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(samples, 40)
  wave.fill(128, 44)
  writeFileSync(song, wave)
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as never
  }, song)

  await test.step('a file is added and played, also after moving to another page', async () => {
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    await page.getByRole('button', { name: 'Add audio files' }).click()
    await page.getByRole('button', { name: 'Play Rain' }).click()
    const audio = page.locator('audio')
    await expect
      .poll(() => audio.evaluate((element: HTMLAudioElement) => element.duration))
      .toBe(60)
    await page.getByRole('textbox', { name: 'New playlist name' }).fill('Calm')
    await page.keyboard.press('Enter')
    await page.getByRole('combobox', { name: 'Add Rain to a playlist' }).selectOption('Calm')
    await shot(page, 'music')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'music-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await expect(audio).toHaveCount(1)
  })

  await test.step('the length and artist are kept, and a playlist is renamed and reordered', async () => {
    const wind = join(temporary, 'Wind.wav')
    copyFileSync(song, wind)
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    const tracks = page.getByRole('region', { name: 'Available tracks' })
    await expect(tracks.getByText('1:00')).toBeVisible()
    await page.getByRole('button', { name: 'Edit Rain' }).click()
    await page.getByRole('textbox', { name: 'Artist' }).fill('The Gutters')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(tracks.getByText('The Gutters')).toBeVisible()
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as never
    }, wind)
    await page.getByRole('button', { name: 'Add audio files' }).click()
    await page.getByRole('combobox', { name: 'Add Wind to a playlist' }).selectOption('Calm')
    await page.getByRole('combobox', { name: 'Playlist', exact: true }).selectOption('Calm')
    await page.getByRole('button', { name: 'Rename this playlist' }).click()
    await page.getByRole('textbox', { name: 'Playlist name', exact: true }).fill('Storms')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'Storms' })).toBeAttached()
    await page.getByRole('button', { name: 'Move Rain down' }).click()
    await expect(tracks.getByRole('listitem').first()).toContainText('Wind')
    await expect(page.getByRole('button', { name: 'Move Rain down' })).toBeDisabled()
    await shot(page, 'music-playlist')
    await page.reload()
    await page.getByRole('button', { name: 'Music', exact: true }).click()
    await page.getByRole('combobox', { name: 'Playlist', exact: true }).selectOption('Storms')
    await expect(tracks.getByRole('listitem').first()).toContainText('Wind')
    await expect(tracks.getByRole('listitem').nth(1)).toContainText('The Gutters')
  })

  await verifyAndClose(session)
})

test('explains how to recover a damaged library and refuses permissions', async () => {
  mkdirSync(userData, { recursive: true })
  const library = join(userData, 'library.db')
  writeFileSync(library, 'this is not a database'.repeat(200))

  await test.step('the failure says what to do and is logged', async () => {
    const child = spawn(ELECTRON, appArguments(join(temporary, 'net-damaged.json')), {
      env: environment()
    })
    let output = ''
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()))
    const code = await new Promise((done) => child.on('close', done))
    expect(code).not.toBe(0)
    expect(output).toContain('Do not delete anything.')
    expect(readFileSync(join(userData, 'logs', 'thewriter.log'), 'utf8')).toContain(
      'startup failed (corrupt)'
    )
  })

  await test.step('a working library asks for no permissions and reaches settings', async () => {
    rmSync(library)
    const session = await launch()
    const { page } = session
    expect(await page.evaluate(() => Notification.requestPermission())).toBe('denied')
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openMenu(page)
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await verifyAndClose(session)
  })
})

test('imports an Obsidian vault into Notes, then files and unfiles a note', async () => {
  const session = await launch()
  const { app, page } = session
  const vault = join(temporary, 'Vault')
  mkdirSync(join(vault, 'Characters'), { recursive: true })
  writeFileSync(join(vault, 'Characters', 'Mara.md'), 'Sails from [[Pier]].')
  writeFileSync(join(vault, 'Characters', 'Jonas.md'), '')
  writeFileSync(join(vault, 'Pier.md'), '## Grey\nA **cold** pier near [[Mara]].')
  writeFileSync(join(vault, 'Sea.md'), 'ترمز إلى البحر. ![[Pier]]')
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as never
  }, vault)

  await test.step('every note arrives uncategorised', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openMenu(page)
    await page.getByRole('link', { name: 'Notes', exact: true }).click()
    await page.getByRole('button', { name: 'Import from Obsidian' }).click()
    await page.getByRole('button', { name: 'Import notes: 4' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'New: 4' })).toBeVisible()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('combobox', { name: 'Show' }).selectOption('none')
    await expect(page.getByRole('button', { name: 'Characters', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Pier', exact: true }).click()
    await expect(page.getByRole('textbox', { name: /Pier/ })).toContainText(
      'A cold pier near Mara.'
    )
    await shot(page, 'vault-import')
  })

  await test.step('importing again adds nothing', async () => {
    await page.getByRole('button', { name: 'Import from Obsidian' }).click()
    await page.getByRole('button', { name: 'Import notes: 4' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Unchanged: 4' })).toBeVisible()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
  })

  await test.step('the vault is one folder, links open and Arabic reads right to left', async () => {
    await page.getByRole('combobox', { name: 'Show' }).selectOption('all')
    await expect(page.getByRole('button', { name: 'Vault', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Sea', exact: true }).click()
    const editor = page.getByRole('textbox', { name: /Sea/ })
    await expect(editor.locator('p').first()).toHaveAttribute('dir', 'rtl')
    await editor.click()
    await expect(editor).toHaveCSS('outline-style', 'none')
    await page.keyboard.press('Control+End')
    await expect(editor.locator('.wiki-link')).toHaveClass(/wiki-open/)
    await shot(page, 'vault-link-open')
    await page.keyboard.type(' x')
    await expect(editor.locator('.wiki-link')).toHaveText('Pier')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await expect(editor.locator('.wiki-link')).toHaveText('Pier')
    const linkLine = (await editor.locator('p').first().boundingBox())!
    await page.keyboard.press('Control+Home')
    await page.mouse.click(linkLine.x + 4, linkLine.y + linkLine.height / 2)
    await page.keyboard.type(' y')
    await expect(editor.locator('.wiki-link')).toHaveText('Pier')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('ArrowRight')
    await editor.locator('.wiki-link').click()
    await expect(editor.locator('.wiki-link')).toHaveClass(/wiki-open/)
    await expect(editor.locator('.wiki-bracket')).toHaveCount(2)
    await shot(page, 'vault-link-editing')
    await page.keyboard.press('Control+Home')
    await expect(editor.locator('.wiki-link')).not.toHaveClass(/wiki-open/)
    await editor.locator('.wiki-link').click()
    await expect(page.getByRole('textbox', { name: /Pier/ })).toBeVisible()
    await page.getByRole('button', { name: 'Back to the previous note' }).click()
    await expect(editor).toBeVisible()
    await editor.locator('.wiki-link').click()
    await expect(page.getByRole('textbox', { name: /Pier/ })).toBeVisible()
    await page.getByRole('button', { name: 'Back to the previous note' }).click()
    await expect(editor).toBeVisible()
    await page.getByRole('button', { name: 'Hide the note list' }).click()
    await shot(page, 'vault-list-hidden')
    const area = (await page.locator('.bw-notes-main').boundingBox())!
    expect(area.width).toBeGreaterThan((await page.evaluate(() => innerWidth)) * 0.9)
    await page.getByRole('button', { name: 'Show the note list' }).click()
    await page.getByRole('button', { name: 'Notes graph' }).click()
    await expect(page.getByRole('group', { name: 'Notes graph' })).toBeVisible()
    await shot(page, 'vault-graph')
    await page.getByRole('button', { name: 'Notes graph' }).click()
    await page.getByRole('button', { name: 'Pier', exact: true }).click()
    await expect(page.getByRole('textbox', { name: /Pier/ })).toContainText('A cold pier')
    await editor.page().locator('.bw-editor-area .ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' x')
    const status = page.locator('.note-status')
    await expect(status).toContainText('Saved')
    const main = (await page.locator('.bw-notes-main').boundingBox())!
    const line = (await status.boundingBox())!
    expect(Math.abs(main.y + main.height - line.y - line.height)).toBeLessThan(3)
    await shot(page, 'vault-note')
  })

  await test.step('filing shows the same note in the profile and unfiling keeps it', async () => {
    await page.getByRole('combobox', { name: 'File under…' }).selectOption('new:character')
    const named = page.getByRole('textbox', { name: 'Name of the new character' })
    await named.fill('Jonas Reed')
    await named.press('Enter')
    await expect(page.getByRole('button', { name: 'Remove from Jonas Reed' })).toBeVisible()
    await openMenu(page)
    await page.getByRole('link', { name: 'Story bible' }).click()
    await page.getByRole('link', { name: 'Jonas Reed', exact: true }).click()
    await openTab(page, 'Notes')
    await page.getByRole('button', { name: 'Pier', exact: true }).click()
    await page.getByRole('button', { name: 'Remove from this profile' }).click()
    await expect(page.getByRole('button', { name: 'Pier', exact: true })).toHaveCount(0)
    await openMenu(page)
    await page.getByRole('link', { name: 'Notes', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pier', exact: true })).toBeVisible()
  })

  await verifyAndClose(session)
})

test('keeps a library of novels with details, covers and a writing streak', async () => {
  const first = await launch()
  const { page } = first
  const novelCard = (target: Page) => target.getByRole('listitem').filter({ hasText: STORY_TITLE })

  await test.step('a new novel starts empty and its first chapter is one click away', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await expect(page.getByText('Words today: 0')).toBeVisible()
    await expect(novelCard(page)).toContainText('Not started')
    await page.getByRole('button', { name: 'Write the first chapter' }).click()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    await page.keyboard.type('The tide came in before dawn')
    await expect(page.getByText('Words: 6')).toBeVisible()
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    await expect(page.getByText('Words today: 6')).toBeVisible()
    await expect(page.getByText('Streak in days: 1, best 1')).toBeVisible()
    await expect(novelCard(page)).toContainText('Edited today')
  })

  await test.step('details and a cover are edited in place', async () => {
    await page.getByRole('button', { name: `Edit ${STORY_TITLE}` }).click()
    await page.getByRole('textbox', { name: 'Genre' }).fill('Literary fiction')
    await page.getByRole('textbox', { name: 'Time period' }).fill('1880s')
    await page.getByRole('textbox', { name: 'Target words' }).fill('80000')
    await page.getByLabel('Deadline').fill('2099-03-15')
    const picture = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 600
      canvas.height = 900
      const brush = canvas.getContext('2d')!
      brush.fillStyle = '#33506b'
      brush.fillRect(0, 0, 600, 900)
      brush.fillStyle = '#e8dcc2'
      brush.fillRect(80, 120, 440, 160)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    await page.getByLabel('Cover picture').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: Buffer.from(picture, 'base64')
    })
    await expect(page.getByRole('button', { name: 'Remove picture' })).toBeVisible()
    await expect(novelCard(page).locator('img')).toHaveCount(0)
    await shot(page, 'library-editing')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('button', { name: `Edit ${STORY_TITLE}` })).toBeFocused()
    await expect(novelCard(page)).toContainText('Literary fiction, 1880s')
    await expect(novelCard(page)).toContainText('6 of 80,000 words')
    await expect(novelCard(page)).toContainText(/Draft due March 15, 2099: \d+ words a day/)
    const cover = novelCard(page).locator('img')
    await expect
      .poll(() =>
        cover.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])
      )
      .toEqual([480, 720])
    expect(await cover.getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/)
    await shot(page, 'library')
  })

  await test.step('a file that is not a picture is refused', async () => {
    await page.getByRole('button', { name: `Edit ${STORY_TITLE}` }).click()
    await page.getByLabel('Cover picture').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not a picture')
    })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Choose a PNG or JPEG picture of at most 10 MB.'
    )
    await page.getByRole('button', { name: 'Remove picture' }).click()
    await page.getByRole('button', { name: 'Remove picture' }).click()
    await page.keyboard.press('Escape')
    await expect(novelCard(page).locator('img')).toHaveCount(1)
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('everything is kept and writing continues where it stopped', async () => {
    const again = second.page
    await expect(novelCard(again)).toContainText('Literary fiction, 1880s')
    await expect(again.getByText('Words today: 6')).toBeVisible()
    await expect(novelCard(again).locator('img')).toHaveCount(1)
    await again.getByRole('link', { name: 'Continue: 1. Chapter 1' }).click()
    await expect(textBox(again, 'Chapter 1')).toBeFocused()
    await expect(textBox(again, 'Chapter 1')).toContainText('before dawn')
    await again.getByRole('link', { name: 'Library', exact: true }).click()
  })

  await test.step('the library reads right to left in the dark', async () => {
    const again = second.page
    await again.keyboard.press('Control+KeyK')
    await again.keyboard.type('Switch between light and dark')
    await again.keyboard.press('Enter')
    await again.keyboard.press('Control+KeyK')
    await again.keyboard.type('Switch language')
    await again.keyboard.press('Enter')
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(again.getByRole('heading', { name: 'رواياتك' })).toBeVisible()
    await shot(again, 'library-arabic-dark')
    await again.setViewportSize({ width: 700, height: 800 })
    expect(
      await again.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true)
    await shot(again, 'library-narrow')
  })

  await verifyAndClose(second)
})

test('keeps the writer, the look and the backups across a restart', async () => {
  const first = await launch()
  const { page } = first

  await test.step('name, goal, language and theme are set', async () => {
    await expect(page.getByRole('heading', { name: 'No novels yet' })).toBeVisible()
    await page.keyboard.press('Control+Comma')
    await expect(page.getByRole('textbox', { name: 'Your name' })).toBeVisible()
    await expect(page.locator('input[type="file"]')).toHaveCount(0)
    await page.getByRole('textbox', { name: 'Daily word goal' }).fill('1000')
    await page.getByRole('textbox', { name: 'Your name' }).fill('Sara')
    await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark')
    await shot(page, 'settings-dark')
    await page.getByRole('button', { name: 'Back up now' }).click()
    await expect(page.getByRole('cell', { name: 'Manual' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Updates' })).toBeVisible()
    await expect(page.getByText('This copy does not update itself.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Check for updates' })).toHaveCount(0)
    await page.keyboard.press('Control+Digit0')
    await expect(page.getByText(/^Good (morning|afternoon|evening), Sara$/)).toBeVisible()
    await expect(page.getByRole('progressbar', { name: "Today's word goal" })).toHaveCount(1)
  })

  await test.step('a name typed just before closing is kept', async () => {
    await page.keyboard.press('Control+Comma')
    await page.getByRole('textbox', { name: 'Your name' }).fill('Sara K')
    await page.getByRole('combobox', { name: 'Language' }).focus()
    await page.getByRole('textbox', { name: 'Your name' }).fill('Sara N')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('everything is there after a restart', async () => {
    const again = second.page
    await expect(again.getByRole('heading', { name: 'No novels yet' })).toBeVisible()
    await expect(again.getByText(/, Sara N$/)).toBeVisible()
    await expect(again.getByText('0 of 1,000 words today')).toBeVisible()
    await expect(again.locator('.library-head img')).toHaveCount(0)
    await expect(again.locator('html')).toHaveAttribute('data-theme', 'dark')
    await shot(again, 'library-writer-dark')
    await again.keyboard.press('Control+Comma')
    await expect(again.getByRole('cell', { name: 'Manual' })).toBeVisible()
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await expect(again.getByRole('textbox', { name: 'اسمك' })).toHaveValue('Sara N')
    await shot(again, 'settings-arabic-dark')
  })

  await verifyAndClose(second)
})

test('captures ideas from any page and never loses one', async () => {
  const first = await launch()
  const { page } = first
  const box = page.getByRole('dialog', { name: 'Capture an idea' })
  const text = box.getByRole('textbox', { name: 'Idea', exact: true })
  const inbox = (target: Page) => target.getByRole('complementary', { name: 'Ideas inbox' })

  await test.step('a line in the library lands in the general inbox', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
    const line = page.getByRole('textbox', { name: 'Idea', exact: true })
    await line.fill('A lighthouse that lies')
    await line.press('Enter')
    await expect(line).toHaveValue('')
    await expect(inbox(page)).toContainText('A lighthouse that lies')
    await expect(inbox(page)).toContainText('General')
  })

  await test.step('the shortcut captures from the middle of a chapter', async () => {
    await page.getByRole('button', { name: 'Write the first chapter' }).click()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    await page.keyboard.press('Control+Shift+KeyI')
    await expect(text).toBeFocused()
    await expect(box.getByRole('combobox', { name: 'Inbox' })).toContainText(STORY_TITLE)
    await page.keyboard.type('The keeper never sleeps')
    await shot(page, 'capture-box')
    await page.keyboard.press('Escape')
    await expect(box).toBeHidden()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    expect(
      await first.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened()
      )
    ).toBe(false)
  })

  await test.step('the novel lists its own ideas', async () => {
    await page.keyboard.press('Control+Digit4')
    await expect(page.getByRole('heading', { name: 'Ideas', exact: true })).toBeVisible()
    await expect(page.getByRole('main')).toContainText('The keeper never sleeps')
    await expect(page.getByRole('main')).not.toContainText('A lighthouse that lies')
    await shot(page, 'ideas-page')
  })

  await test.step('an idea still being typed survives closing the app', async () => {
    await page.getByRole('button', { name: 'Idea', exact: true }).click()
    await expect(text).toBeFocused()
    await page.keyboard.type('Typed as the window closed')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('every idea is in the library after a restart, also in Arabic', async () => {
    const again = second.page
    await again
      .getByRole('link', { name: 'Library', exact: true })
      .or(again.getByRole('heading', { name: 'Your novels' }))
      .first()
      .waitFor()
    await again.keyboard.press('Control+Digit0')
    for (const idea of [
      'A lighthouse that lies',
      'The keeper never sleeps',
      'Typed as the window closed'
    ]) {
      await expect(inbox(again)).toContainText(idea)
    }
    await shot(again, 'library-inbox')
    await inbox(again).getByRole('button', { name: 'Delete idea: A lighthouse that lies' }).click()
    await again.getByRole('button', { name: 'Delete idea', exact: true }).click()
    await expect(inbox(again)).not.toContainText('A lighthouse that lies')
    await again.keyboard.press('Control+KeyK')
    await again.keyboard.type('Switch language')
    await again.keyboard.press('Enter')
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    await shot(again, 'library-inbox-arabic')
    await again.setViewportSize({ width: 700, height: 800 })
    expect(
      await again.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true)
    await shot(again, 'library-inbox-narrow')
  })

  await verifyAndClose(second)
})

test('searches the manuscript in both languages and keeps a to-do list', async () => {
  const first = await launch()
  const { page } = first
  const arabicHouse = 'البَيْتِ'
  const selection = (target: Page) => target.evaluate(() => getSelection()?.toString() ?? '')
  const search = (target: Page) => target.getByRole('complementary', { name: 'Search' })
  const todo = (target: Page) => target.getByRole('complementary', { name: 'To-do' })
  const toggle = (target: Page, name: string) => target.getByRole('button', { name, exact: true })
  const find = (target: Page, query: string) =>
    search(target).getByRole('searchbox', { name: 'Search the manuscript' }).fill(query)
  const snippets = (target: Page) => search(target).locator('.search-snippet')
  const values = (target: Page) =>
    target
      .locator('.task-text')
      .evaluateAll((boxes) => boxes.map((box) => (box as HTMLTextAreaElement).value))

  await test.step('words typed a moment ago are found and opened at the match', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    const filler = Array.from({ length: 80 }, (_, line) => `<p>Filler line ${line + 1}</p>`)
    await pasteHtml(
      page,
      ['<p>The quiet Harbour</p>', ...filler, '<p>A second harbour</p>'].join('')
    )
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' at dusk')
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await toggle(page, 'Search').click()
    await find(page, 'harbour')
    await expect(snippets(page)).toHaveText(['The quiet Harbour', 'A second harbour at dusk'])
    await expect(snippets(page).first().locator('mark')).toHaveText('Harbour')
    await shot(page, 'search-panel')
    await snippets(page).nth(1).click()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    await expect.poll(() => selection(page)).toBe('harbour')
    await expect(page.getByText('A second harbour at dusk')).toBeInViewport()
    await page.keyboard.type('quay')
    await expect(page.getByText('A second quay at dusk')).toBeVisible()
  })

  await test.step('going back shows the same search with fresh results', async () => {
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await expect(
      search(page).getByRole('searchbox', { name: 'Search the manuscript' })
    ).toHaveValue('harbour')
    await expect(snippets(page)).toHaveText(['The quiet Harbour'])
  })

  await test.step('Arabic is found without its marks, and Arabic digits as Western ones', async () => {
    await page.getByRole('link', { name: 'Write Chapter 2' }).click()
    await page.getByRole('button', { name: 'Right to left' }).click()
    await textBox(page, 'Chapter 2').click()
    await page.keyboard.type(`في ${arabicHouse} الكبير عام ٢٠٢٦`)
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await find(page, '2026')
    await expect(snippets(page).locator('mark')).toHaveText('٢٠٢٦')
    await find(page, 'بيت')
    await expect(snippets(page).locator('mark')).toHaveText('بَيْتِ')
    await find(page, 'البيت')
    await expect(snippets(page).locator('mark')).toHaveText(arabicHouse)
    await expect(snippets(page)).toHaveAttribute('dir', 'rtl')
    await shot(page, 'search-arabic-text')
    await snippets(page).click()
    await expect(textBox(page, 'Chapter 2')).toBeFocused()
    await expect.poll(() => selection(page)).toBe(arabicHouse)
  })

  await test.step('to-dos are added, ticked and edited', async () => {
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await toggle(page, 'To-do').click()
    const entry = todo(page).getByRole('textbox', { name: 'New to-do' })
    await entry.fill('Check the tides')
    await entry.press('Enter')
    await expect(entry).toHaveValue('')
    await entry.fill('Name the lamp')
    await entry.press('Enter')
    await expect.poll(() => values(page)).toEqual(['Check the tides', 'Name the lamp'])
    await todo(page).getByRole('checkbox', { name: 'Done: Check the tides' }).check()
    await expect.poll(() => values(page)).toEqual(['Name the lamp', 'Check the tides'])
    await entry.fill('Half a thought')
    await toggle(page, 'Search').click()
    await toggle(page, 'To-do').click()
    await expect(entry).toHaveValue('Half a thought')
    await shot(page, 'todo-panel')
    const lamp = todo(page).getByRole('textbox', { name: 'To-do 1', exact: true })
    await lamp.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' room')
  })

  await verifyAndClose(first)
  const second = await launch()

  await test.step('the list survives a restart, with what was never entered', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await toggle(again, 'To-do').click()
    await expect
      .poll(() => values(again))
      .toEqual(['Name the lamp room', 'Half a thought', 'Check the tides'])
    await expect(todo(again).getByRole('checkbox', { name: 'Done: Check the tides' })).toBeChecked()
    await todo(again).getByRole('button', { name: 'Delete to-do: Half a thought' }).click()
    const dialog = again.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(() => values(again)).toEqual(['Name the lamp room', 'Check the tides'])
  })

  await test.step('both panels read right to left in Arabic', async () => {
    const again = second.page
    await again.keyboard.press('Control+Comma')
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await again.keyboard.press('Control+Digit0')
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await expect(again.getByRole('complementary', { name: 'المهام' })).toBeVisible()
    await expect.poll(() => values(again)).toEqual(['Name the lamp room', 'Check the tides'])
    await shot(again, 'todo-arabic')
    await again.getByRole('button', { name: 'بحث', exact: true }).click()
    const panel = again.getByRole('complementary', { name: 'بحث' })
    await panel.getByRole('searchbox', { name: 'البحث في المخطوطة' }).fill('quay')
    await expect(panel.locator('.search-snippet mark')).toHaveText('quay')
    await shot(again, 'search-arabic-interface')
  })

  await verifyAndClose(second)
})

function storedSprints() {
  const database = new DatabaseSync(join(userData, 'library.db'))
  const rows = database
    .prepare('SELECT words, ended_at IS NOT NULL AS ended FROM sprints ORDER BY seq')
    .all()
    .map((row) => `${row.words} ${row.ended ? 'ended' : 'open'}`)
  database.close()
  return rows
}

function renameTable(from: string, to: string) {
  const database = new DatabaseSync(join(userData, 'library.db'))
  database.exec(`ALTER TABLE ${from} RENAME TO ${to}`)
  database.close()
}

function ageOpenSprint(minutes: number) {
  const database = new DatabaseSync(join(userData, 'library.db'))
  database
    .prepare('UPDATE sprints SET started_at = ? WHERE ended_at IS NULL')
    .run(new Date(Date.now() - minutes * 60_000).toISOString())
  database.close()
}

test('times a writing sprint and records it, also when the window closes during it', async () => {
  const first = await launch()
  const { page } = first
  const toggle = (target: Page) => target.getByRole('button', { name: 'Sprint', exact: true })
  const panel = (target: Page) => target.getByRole('complementary', { name: 'Sprint' })
  const status = (target: Page) => target.getByRole('group', { name: 'Sprint', exact: true })
  const results = (target: Page) => panel(target).locator('.sprint-result > span:first-child')
  const start = (target: Page) => panel(target).getByRole('button', { name: 'Start' }).click()

  await test.step('a sprint is started and counts only what is typed during it', async () => {
    await createProject(page, 'Create your first novel', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('Before the sprint')
    const aid = page.getByRole('complementary', { name: 'Readability' })
    await page.getByRole('button', { name: 'Readability', exact: true }).click()
    await toggle(page).click()
    await expect(aid).toBeHidden()
    await toggle(page).click()
    await expect(aid).toBeVisible()
    await toggle(page).click()
    await expect(panel(page).getByRole('textbox', { name: 'Minutes' })).toHaveValue('15')
    await panel(page).getByRole('textbox', { name: 'Word target' }).fill('50')
    await start(page)
    await expect(panel(page)).toBeHidden()
    await expect(aid).toBeVisible()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    await expect(status(page)).toContainText(/Time left: 1[45]:\d\d/)
    await page.keyboard.type(' came four new words')
    await expect(status(page)).toContainText('Sprint words: 4 of 50')
    await shot(page, 'sprint-running')
  })

  await test.step('stopping it shows the result', async () => {
    await page.keyboard.type(' quickly')
    await status(page).getByRole('button', { name: 'Stop' }).click()
    await expect(status(page)).toBeHidden()
    await expect(page.getByText('Sprint finished. Words: 5 of 50')).toBeVisible()
    await toggle(page).click()
    await expect(results(page)).toHaveText(['Sprint words: 5 of 50'])
    await shot(page, 'sprint-results')
  })

  await test.step('a sprint whose time is up ends away from the editor', async () => {
    await start(page)
    await expect(status(page)).toBeVisible()
    ageOpenSprint(16)
    renameTable('sprints', 'sprints_away')
    const unreadable = (problem: string) => problem.includes('no such table: sprints')
    await page.reload()
    await expect.poll(() => first.problems.some(unreadable)).toBe(true)
    const finished = page.getByText('Sprint finished. Words: 0')
    await expect(finished).toBeHidden()
    renameTable('sprints_away', 'sprints')
    await expect(finished).toBeVisible()
    const others = first.problems.filter((problem) => !unreadable(problem))
    first.problems.splice(0, first.problems.length, ...others)
    expect(storedSprints()).toEqual(['5 ended', '0 ended'])
  })

  await test.step('the window closes during a sprint', async () => {
    await page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await toggle(page).click()
    await start(page)
    await expect(status(page)).toBeVisible()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' then three more')
  })

  await verifyAndClose(first)
  expect(storedSprints()).toEqual(['5 ended', '0 ended', '3 ended'])
  const second = await launch()

  await test.step('its result was recorded with its words, also read in Arabic', async () => {
    const again = second.page
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.getByRole('link', { name: 'Write Chapter 1' }).click()
    await expect(textBox(again, 'Chapter 1')).toContainText('then three more')
    await expect(status(again)).toBeHidden()
    await toggle(again).click()
    await expect(results(again)).toHaveText([
      'Sprint words: 3',
      'Sprint words: 0',
      'Sprint words: 5 of 50'
    ])
    await again.keyboard.press('Control+Comma')
    await again.getByRole('combobox', { name: 'Language' }).selectOption('ar')
    await again.keyboard.press('Control+Digit0')
    await again.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await again.locator('a[href$="/manuscript/book"]').click()
    await again.getByRole('link', { name: 'Chapter 1', exact: true }).click()
    await again.getByRole('button', { name: 'سباق الكتابة', exact: true }).click()
    const arabic = again.getByRole('complementary', { name: 'سباق الكتابة' })
    await arabic.getByRole('button', { name: 'ابدأ' }).click()
    const running = again.getByRole('group', { name: 'سباق الكتابة', exact: true })
    await expect(running).toContainText('الوقت المتبقي')
    await shot(again, 'sprint-arabic')
    await running.getByRole('button', { name: 'إيقاف' }).click()
    await expect(running).toBeHidden()
  })

  await verifyAndClose(second)
})

test('moves the scene cards of an older library into the scenario page', async () => {
  mkdirSync(userData, { recursive: true })
  const database = new DatabaseSync(join(userData, 'library.db'))
  database.exec(readFileSync(join(ROOT, 'src/main/db/fixtures/schema-3.sql'), 'utf8'))
  database.close()
  const session = await launch()
  const { page } = session

  await expect(page.getByText('Words today: 0')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Continue: 1. Arrival' })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
  await expect(row(page, 'Arrival')).toBeVisible()
  await openScenario(page)
  await page.getByRole('link', { name: 'Scenes', exact: true }).click()
  const label = page.getByRole('region', { name: 'Arrival' })
  await expect(label.getByRole('textbox', { name: 'Scene 1, point 1' })).toHaveValue('A letter')
  await expect(label.getByRole('textbox', { name: 'Scene 2, point 1' })).toHaveValue('A knock')
  await expect(page.getByRole('textbox', { name: 'Scene 3, point 1' })).toHaveValue('Loose idea')
  await shot(page, 'upgraded-scenes')
  expect(
    readdirSync(join(userData, 'backups')).filter((name) => name.startsWith('premigrate'))
  ).toHaveLength(1)

  await verifyAndClose(session)
})

async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR) {
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(process.env.SHOTS_DIR, `${name}.png`) })
  }
}

test('upgrades a library from before the dashboard with nothing lost', async () => {
  mkdirSync(userData, { recursive: true })
  const database = new DatabaseSync(join(userData, 'library.db'))
  database.exec(readFileSync(join(ROOT, 'src/main/db/fixtures/schema-4.sql'), 'utf8'))
  database.close()
  const session = await launch()
  const { page } = session

  const upgraded = page.getByRole('listitem').filter({ hasText: STORY_TITLE })
  await expect(upgraded).toContainText('Words: 4')
  await page.getByRole('link', { name: 'Continue: 1. Arrival' }).click()
  await expect(textBox(page, 'Arrival')).toContainText('The quiet harbour')
  expect(
    readdirSync(join(userData, 'backups')).filter((name) => name.startsWith('premigrate'))
  ).toHaveLength(1)

  await verifyAndClose(session)
})

function box(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect()
      return { x, y, width, height, right, bottom }
    })
}

function overflow(page: Page) {
  return page.locator('.frame-body').evaluate((element) => ({
    sideways: element.scrollWidth - element.clientWidth,
    down: element.scrollHeight - element.clientHeight
  }))
}

function rootSize(page: Page) {
  return page.evaluate(() => getComputedStyle(document.documentElement).fontSize)
}

test('lays the library out as a writing desk that fills the window', async () => {
  const session = await launch()
  const { page } = session

  await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
  await page.getByRole('link', { name: 'Library', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Continue writing' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Write the first chapter' }).click()
  await expect(textBox(page, 'Chapter 1')).toBeFocused()
  await page.keyboard.type('The tide came in before dawn')
  await page.getByRole('link', { name: 'Library', exact: true }).click()

  await test.step('a wide window has larger type, a shelf and a full height ideas column', async () => {
    await page.setViewportSize({ width: 2560, height: 1360 })
    await expect.poll(() => rootSize(page)).toBe('19px')
    const resume = page.getByRole('region', { name: STORY_TITLE })
    await expect(resume).toContainText('The tide came in before dawn')
    const body = await box(page, '.frame-body')
    const side = await box(page, '.desk-side')
    const panel = await box(page, '.resume')
    expect(Math.abs(side.right - body.right)).toBeLessThanOrEqual(1)
    expect(Math.abs(side.y - body.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(side.bottom - body.bottom)).toBeLessThanOrEqual(1)
    expect(panel.right).toBeLessThan(side.x)
    expect(panel.width).toBeGreaterThan(1800)
    const cover = await box(page, '.novels .novel-cover')
    expect(cover.height / cover.width).toBeCloseTo(1.5, 1)
    expect(cover.width).toBeGreaterThan(180)
    expect(cover.width).toBeLessThanOrEqual(12.5 * 19 + 1)
    expect(await overflow(page)).toEqual({ sideways: 0, down: 0 })
    await shot(page, 'desk-wide')
  })

  await test.step('the novel editor spans the whole shelf', async () => {
    await page.getByRole('button', { name: `Edit ${STORY_TITLE}` }).click()
    const shelf = await box(page, '.novels .cards')
    expect((await box(page, '.novel.editing')).width).toBeCloseTo(shelf.width, 0)
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  })

  await test.step('continue writing lands on a full page sheet that scrolls', async () => {
    await page.getByRole('link', { name: 'Continue writing' }).click()
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    const body = await box(page, '.frame-body')
    const sheet = await box(page, '.writing-page')
    const footer = await box(page, '.writing-footer')
    expect(body.bottom - footer.bottom).toBeLessThanOrEqual(32)
    expect(footer.y - sheet.bottom).toBeLessThanOrEqual(16)
    expect(sheet.height).toBeGreaterThan(900)
    expect((await overflow(page)).sideways).toBe(0)
    await textBox(page, 'Chapter 1').evaluate((element: HTMLElement) => element.blur())
    await page.mouse.click(sheet.x + sheet.width / 2, body.y + 300)
    await expect(textBox(page, 'Chapter 1')).toBeFocused()
    await shot(page, 'desk-writing')
    await page.getByRole('link', { name: 'Library', exact: true }).click()
  })

  await test.step('a smaller window keeps the ideas beside the shelf', async () => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const side = await box(page, '.desk-side')
    expect((await box(page, '.resume')).right).toBeLessThan(side.x)
    expect((await overflow(page)).sideways).toBe(0)
    await shot(page, 'desk-medium')
  })

  await test.step('a narrow window stacks the ideas under the shelf', async () => {
    await page.setViewportSize({ width: 700, height: 800 })
    await expect.poll(() => rootSize(page)).toBe('16px')
    expect((await box(page, '.desk-side')).y).toBeGreaterThanOrEqual(
      (await box(page, '.novels')).bottom
    )
    expect((await overflow(page)).sideways).toBe(0)
    await shot(page, 'desk-narrow')
  })

  await test.step('right to left mirrors the desk', async () => {
    await page.keyboard.press('Control+KeyK')
    await page.keyboard.type('Switch language')
    await page.keyboard.press('Enter')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    expect((await overflow(page)).sideways).toBe(0)
    await page.setViewportSize({ width: 2560, height: 1360 })
    await expect(page.getByRole('link', { name: 'تابع الكتابة' })).toBeVisible()
    const side = await box(page, '.desk-side')
    expect(side.x - (await box(page, '.frame-body')).x).toBeLessThanOrEqual(1)
    expect((await box(page, '.resume')).x).toBeGreaterThan(side.right)
    expect((await overflow(page)).sideways).toBe(0)
    const title = await box(page, '.novels .card-title')
    expect(title.right).toBeCloseTo((await box(page, '.novels .novel-cover')).right, 0)
    await shot(page, 'desk-wide-arabic')
  })

  await verifyAndClose(session)
})

async function openBible(page: Page) {
  await openMenu(page)
  await page.getByRole('link', { name: 'Story bible', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Story bible', exact: true })).toBeVisible()
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
  if (await menu.isVisible()) await closeMenu(page)
}

async function addProfile(page: Page, opener: string, name: string) {
  await page.getByRole('button', { name: opener }).click()
  await page.getByRole('textbox', { name: 'Name of the new profile' }).fill(name)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(name)
}

async function backToList(page: Page) {
  await page.getByRole('link', { name: 'Back to the list' }).click()
  await expect(page.getByRole('heading', { name: 'Story bible', exact: true })).toBeVisible()
}

async function openTab(page: Page, name: string) {
  await page.getByRole('tab', { name }).click()
  await expect(page.getByRole('tab', { name, selected: true })).toBeVisible()
}

async function openByPalette(page: Page, query: string) {
  await page.keyboard.press('Control+KeyK')
  await page.keyboard.type(query)
  await expect(
    page
      .getByRole('listbox')
      .getByRole('option', { name: new RegExp(query) })
      .first()
  ).toBeVisible()
  await page.keyboard.press('Enter')
}

test('keeps characters, places and terms in a story bible, also right to left', async () => {
  const first = await launch()
  const { page } = first

  await test.step('characters, places with a region, and terms are added and renamed', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openBible(page)
    await expect(page.getByRole('tab', { name: 'Characters', selected: true })).toBeVisible()
    await addProfile(page, 'New character', 'Mara')
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Marit')
    await page.keyboard.press('Enter')
    await backToList(page)
    const characters = page.getByRole('list', { name: 'Characters' })
    await expect(characters.getByRole('link', { name: 'Marit' })).toBeVisible()
    await page.getByRole('tab', { name: 'Places' }).click()
    await addProfile(page, 'New place', 'Coast')
    await backToList(page)
    await page.getByRole('tab', { name: 'Places' }).click()
    await addProfile(page, 'New place', 'Bay')
    await page.getByRole('combobox', { name: 'Inside' }).selectOption({ label: 'Coast' })
    await backToList(page)
    await page.getByRole('tab', { name: 'Places' }).click()
    const coast = page.getByRole('list', { name: 'Places' }).getByRole('listitem').first()
    await expect(coast.getByRole('link', { name: 'Bay' })).toBeVisible()
    await shot(page, 'bible-list')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'bible-list-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.getByRole('tab', { name: 'Terms' }).click()
    await addProfile(page, 'New term', 'Tidewalker')
    await backToList(page)
    await page.getByRole('tab', { name: 'Terms' }).click()
    await page.getByRole('button', { name: 'Tidewalker' }).click()
    await shot(page, 'bible-glossary')
  })

  await test.step('search finds profiles of every kind by the start of a word', async () => {
    await page.getByRole('searchbox', { name: 'Search profiles' }).fill('mar')
    const results = page.getByRole('list', { name: 'Search results' })
    await expect(results.getByRole('link')).toHaveCount(1)
    await expect(results.getByRole('link', { name: 'Marit' })).toBeVisible()
    await page.getByRole('searchbox', { name: 'Search profiles' }).fill('tide')
    await expect(results.getByRole('link')).toHaveCount(1)
    await expect(results.getByRole('link', { name: 'Tidewalker' })).toBeVisible()
    await page.getByRole('searchbox', { name: 'Search profiles' }).fill('zzz')
    await expect(page.getByText('No profile matches')).toBeVisible()
    await page.getByRole('searchbox', { name: 'Search profiles' }).fill('')
  })

  await verifyAndClose(first)
  const second = await launch()
  const again = second.page

  await test.step('everything is there after a restart and the palette finds it', async () => {
    await again
      .getByRole('heading', { name: 'Your novels' })
      .or(again.getByRole('link', { name: 'Library', exact: true }))
      .first()
      .waitFor()
    await openByPalette(again, STORY_TITLE)
    await openByPalette(again, 'Marit')
    await expect(again.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Marit')
    await backToList(again)
    await again.getByRole('tab', { name: 'Places' }).click()
    const coast = again.getByRole('list', { name: 'Places' }).getByRole('listitem').first()
    await expect(coast.getByRole('link', { name: 'Bay' })).toBeVisible()
  })

  await test.step('deleting a place keeps its region and asks first', async () => {
    await again.getByRole('link', { name: 'Coast' }).click()
    await again.getByRole('button', { name: 'Delete', exact: true }).click()
    await again.getByRole('button', { name: 'Cancel' }).click()
    await expect(again.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Coast')
    await again.getByRole('button', { name: 'Delete', exact: true }).click()
    await again.getByRole('button', { name: 'Delete profile' }).click()
    await expect(again.getByRole('link', { name: 'Coast' })).toHaveCount(0)
    await expect(again.getByRole('link', { name: 'Bay' })).toBeVisible()
  })

  await test.step('it reads right to left in Arabic with Arabic names', async () => {
    await again.keyboard.press('Control+KeyK')
    await again.keyboard.type('Switch language')
    await again.keyboard.press('Enter')
    await expect(again.locator('html')).toHaveAttribute('dir', 'rtl')
    await again.getByRole('tab', { name: 'الشخصيات' }).click()
    await again.getByRole('button', { name: 'شخصية جديدة' }).click()
    await again.getByRole('textbox', { name: 'اسم الملف الجديد' }).fill('مريم')
    await again.keyboard.press('Enter')
    await expect(again.getByRole('textbox', { name: 'الاسم', exact: true })).toHaveValue('مريم')
    await shot(again, 'bible-arabic')
    await again.emulateMedia({ colorScheme: 'dark' })
    await shot(again, 'bible-arabic-dark')
    await again.emulateMedia({ colorScheme: 'light' })
    expect(
      await again.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
    ).toBe(true)
  })

  await verifyAndClose(second)
})

test('keeps profile fields, answers and pictures, and puts the pictures in backups', async () => {
  const first = await launch()
  const { page } = first

  await test.step('fields and questionnaire answers are typed and saved', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openBible(page)
    await addProfile(page, 'New character', 'Mara')
    await page.getByRole('textbox', { name: 'Role' }).fill('Lighthouse keeper')
    await page.getByRole('textbox', { name: 'Background' }).fill('Grew up on the coast')
    await expect(page.getByText('0 of 11 answered')).toBeVisible()
    await page.getByText('Questionnaire', { exact: true }).click()
    await page.getByRole('textbox', { name: 'What is this character most afraid of?' }).fill('Fire')
    await expect(page.getByText('1 of 11 answered')).toBeVisible()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  })

  await test.step('a picture is added, captioned and shrunk', async () => {
    const picture = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 2400
      canvas.height = 1600
      const brush = canvas.getContext('2d')!
      brush.fillStyle = '#2b6659'
      brush.fillRect(0, 0, 2400, 1600)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    await openTab(page, 'Images')
    await page.getByLabel('Add a picture').setInputFiles({
      name: 'portrait.png',
      mimeType: 'image/png',
      buffer: Buffer.from(picture, 'base64')
    })
    const image = page.getByRole('img', { name: 'Picture 1 of Mara' })
    await expect(image).toBeVisible()
    expect(await image.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBe(1280)
    await page.getByRole('textbox', { name: 'Caption' }).fill('On the pier')
    await page.keyboard.press('Enter')
    await shot(page, 'profile')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'profile-dark')
    await page.emulateMedia({ colorScheme: 'light' })
  })

  await test.step('typing right before closing is kept', async () => {
    await openTab(page, 'Overview')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByRole('textbox', { name: 'Role' }).fill('Captain')
    await page.getByRole('textbox', { name: 'Age' }).fill('41')
  })

  await verifyAndClose(first)
  const second = await launch()
  const again = second.page

  await test.step('everything is there after a restart', async () => {
    await again
      .getByRole('heading', { name: 'Your novels' })
      .or(again.getByRole('link', { name: 'Library', exact: true }))
      .first()
      .waitFor()
    await openByPalette(again, STORY_TITLE)
    await openByPalette(again, 'Mara')
    await expect(again.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Mara')
    await expect(again.getByText('Captain', { exact: true })).toBeVisible()
    await expect(again.getByText('41', { exact: true })).toBeVisible()
    await expect(again.getByText('Grew up on the coast')).toBeVisible()
    await expect(again.getByText('1 of 11 answered')).toBeVisible()
    await shot(again, 'profile-overview')
    await openTab(again, 'Images')
    await expect(again.getByRole('textbox', { name: 'Caption' })).toHaveValue('On the pier')
  })

  await test.step('a manual backup holds the picture', async () => {
    await again.keyboard.press('Control+Comma')
    await again.getByRole('button', { name: 'Back up now' }).click()
    await expect(again.getByRole('cell', { name: 'Manual' })).toBeVisible()
    const file = readdirSync(join(userData, 'backups')).find((name) => name.startsWith('manual'))!
    const copy = new DatabaseSync(join(userData, 'backups', file))
    const rows = copy.prepare('SELECT caption, length(bytes) AS size FROM item_images').all() as {
      caption: string
      size: number
    }[]
    copy.close()
    expect(rows).toHaveLength(1)
    expect(rows[0].caption).toBe('On the pier')
    expect(rows[0].size).toBeGreaterThan(100)
  })

  await test.step('removing a picture asks first', async () => {
    await openByPalette(again, STORY_TITLE)
    await openByPalette(again, 'Mara')
    await openTab(again, 'Images')
    await again.getByRole('button', { name: 'Remove picture 1' }).click()
    await again.getByRole('button', { name: 'Remove picture', exact: true }).click()
    await expect(again.getByText('No pictures yet')).toBeVisible()
  })

  await verifyAndClose(second)
})

test('keeps notes with tags and links, and links follow a renamed profile', async () => {
  const first = await launch()
  const { page } = first

  await test.step('a note on a character links to a place with [[ and carries a tag', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openBible(page)
    await page.getByRole('tab', { name: 'Places' }).click()
    await addProfile(page, 'New place', 'Harbour')
    await backToList(page)
    await page.getByRole('tab', { name: 'Characters' }).click()
    await addProfile(page, 'New character', 'Mara')
    await openTab(page, 'Notes')
    await page.getByRole('button', { name: 'New note' }).click()
    const note = page.getByRole('textbox', { name: 'Text of Untitled note' })
    await note.click()
    await page.keyboard.type('Sails from [[Har')
    const suggestions = page.getByRole('listbox', { name: 'Link suggestions' })
    await expect(suggestions.getByText('Harbour')).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('every #voyage')
    await expect(note.locator('.wiki-link')).toHaveText('Harbour')
    await page.getByRole('textbox', { name: 'Note title' }).fill('Mooring')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
    await shot(page, 'notes')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'notes-dark')
    await page.emulateMedia({ colorScheme: 'light' })
  })

  await test.step('the place shows the note linking to it, and renaming the place updates the link', async () => {
    await openByPalette(page, 'Harbour')
    await openTab(page, 'Notes')
    await expect(page.getByRole('link', { name: 'Mooring' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Old Harbour')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
      'Old Harbour'
    )
  })

  await verifyAndClose(first)
  const second = await launch()
  const again = second.page

  await test.step('after a restart the note, its tag and the renamed link are still there', async () => {
    await again
      .getByRole('heading', { name: 'Your novels' })
      .or(again.getByRole('link', { name: 'Library', exact: true }))
      .first()
      .waitFor()
    await openByPalette(again, STORY_TITLE)
    await openByPalette(again, 'Mara')
    await openTab(again, 'Notes')
    await again.getByRole('button', { name: 'Mooring' }).click()
    const note = again.getByRole('textbox', { name: 'Text of Mooring' })
    await expect(note.locator('.wiki-link')).toHaveText('Old Harbour')
    await expect(note).toContainText('#voyage')
    await expect(
      again
        .getByRole('group', { name: 'Filter notes by tag' })
        .getByRole('button', { name: '#voyage' })
    ).toBeVisible()
  })

  await test.step('clicking the link opens the place', async () => {
    await again.getByRole('textbox', { name: 'Text of Mooring' }).locator('.wiki-link').click()
    await expect(again.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
      'Old Harbour'
    )
  })

  await verifyAndClose(second)
})

test('shows where a character appears and maps relationships', async () => {
  const first = await launch()
  const { page } = first

  await test.step('a chapter names a character that has an alias', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The Captain met Jonas at the pier')
    await expect.poll(() => savedText(page, STORY_TITLE, 'Chapter 1')).toContain('pier')
  })

  await test.step('profiles are added and a chapter shows under the name or alias it uses', async () => {
    await openBible(page)
    await addProfile(page, 'New character', 'Mara')
    await page.getByRole('textbox', { name: 'Other names' }).fill('Captain')
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
    await backToList(page)
    await addProfile(page, 'New character', 'Jonas')
    await backToList(page)
    await addProfile(page, 'New character', 'Lena')
    await expect(page.getByText('Not named in any chapter or scene yet')).toBeVisible()
    await openByPalette(page, 'Mara')
    await expect(
      page.getByRole('list', { name: 'Appears in' }).getByRole('link', { name: 'Chapter 1' })
    ).toBeVisible()
    await openTab(page, 'Timeline')
    await expect(page.getByRole('link', { name: /Chapter 1/ })).toBeVisible()
    await shot(page, 'timeline')
  })

  await test.step('a relationship is added and shown on the map and the graph', async () => {
    await openTab(page, 'Graph')
    await page.getByRole('combobox', { name: 'Related profile' }).selectOption({ label: 'Jonas' })
    await page.getByRole('textbox', { name: 'Relationship', exact: true }).fill('sister of')
    await page.getByRole('button', { name: 'Add relationship' }).click()
    await expect(page.getByRole('list', { name: 'Relationships' })).toContainText(
      'Mara sister of Jonas'
    )
    await page.getByRole('link', { name: 'Relationship map' }).click()
    await expect(page.getByRole('group', { name: 'Relationship map' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Connections' })).toContainText(
      'Mara sister of Jonas'
    )
    await shot(page, 'relationship-map')
    const graphNode = page
      .getByRole('group', { name: 'Relationship map' })
      .getByRole('link', { name: 'Jonas' })
    await graphNode.focus()
    await page.keyboard.press('Shift')
    expect(await graphNode.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
      'none'
    )
    await expect(graphNode.locator('.graph-halo')).toHaveCSS('opacity', '1')
    await shot(page, 'graph-focus')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'graph-focus-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await graphNode.blur()
    await graphNode.hover()
    await expect(graphNode.locator('.graph-halo')).toHaveCSS('opacity', '1')
    await shot(page, 'graph-hover')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'relationship-map-dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.getByRole('link', { name: 'Back to the story bible' }).click()
    await openByPalette(page, 'Jonas')
    await openTab(page, 'Graph')
    await page.getByRole('link', { name: 'Notes graph' }).click()
    await expect(page.getByRole('group', { name: 'Notes graph' })).toBeVisible()
    await page
      .getByRole('group', { name: 'Notes graph' })
      .getByRole('link', { name: 'Lena' })
      .click()
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Lena')
  })

  await verifyAndClose(first)
  const second = await launch()
  const again = second.page

  await test.step('the relationship is still there after a restart', async () => {
    await again
      .getByRole('heading', { name: 'Your novels' })
      .or(again.getByRole('link', { name: 'Library', exact: true }))
      .first()
      .waitFor()
    await openByPalette(again, STORY_TITLE)
    await openByPalette(again, 'Jonas')
    await openTab(again, 'Graph')
    await expect(again.getByRole('list', { name: 'Relationships' })).toContainText(
      'Mara sister of Jonas'
    )
  })

  await verifyAndClose(second)
})

test('opens the story bible beside the text without interrupting writing', async () => {
  const first = await launch()
  const { page } = first

  await test.step('a character with a role exists and a chapter is open', async () => {
    await createProject(page, 'Create your first novel', /^Novel/, STORY_TITLE)
    await openBible(page)
    await addProfile(page, 'New character', 'Mara')
    await page.getByRole('textbox', { name: 'Role' }).fill('Lighthouse keeper')
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
    await openMenu(page)
    await page.getByRole('link', { name: 'Manuscript', exact: true }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The sea was quiet')
  })

  await test.step('the panel opens and shows the profile while text keeps saving', async () => {
    await page.getByRole('button', { name: 'Story bible', exact: true }).click()
    const panel = page.getByRole('complementary', { name: 'Story bible' })
    await panel.getByRole('button', { name: 'Mara' }).click()
    await expect(panel.getByText('Lighthouse keeper')).toBeVisible()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' tonight')
    await shot(page, 'bible-panel')
    await page.getByRole('button', { name: 'Story bible', exact: true }).click()
    await expect(page.getByRole('complementary', { name: 'Story bible' })).toBeHidden()
    await page.keyboard.type(' again')
    await expect
      .poll(() => savedText(page, STORY_TITLE, 'Chapter 1'))
      .toContain('quiet tonight again')
  })

  await verifyAndClose(first)
})
