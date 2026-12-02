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
    await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible()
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
    await createProject(page, 'Create your first project', /^Novel/, NOVEL_TITLE)
    await openMenu(page)
    await expect(sidebarLinks(page)).toHaveCount(4)
    await closeMenu(page)
    await page.getByRole('link', { name: 'Library', exact: true }).click()
  })

  await test.step('a blank project opens with the essentials', async () => {
    await createProject(page, 'New project', /^Blank/, BLANK_TITLE)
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
      .toEqual([
        'manuscript||shown',
        'ideas|Scraps|shown',
        'bible||hidden'
      ])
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
    await createProject(page, 'Create your first project', /^Blank/, STORY_TITLE)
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
  })

  await test.step('a chapter is moved with the keyboard', async () => {
    await row(page, 'Chapter 2').focus()
    await page.keyboard.press('Alt+ArrowDown')
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 1|draft|', 'Chapter 2|draft|'])
    await row(page, 'Chapter 2').focus()
    await page.keyboard.press('Alt+ArrowUp')
    await expect
      .poll(() => savedManuscript(page, STORY_TITLE))
      .toEqual(['Chapter 2|draft|', 'Chapter 1|draft|'])
  })

  await test.step('scene cards and planning fields are added', async () => {
    await page.getByRole('link', { name: 'Scenes of Chapter 1: 0' }).click()
    await page.getByRole('button', { name: 'Add scene' }).click()
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 1' })).toBeFocused()
    await page.keyboard.type('A letter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 2' })).toBeFocused()
    await page.keyboard.type('A knock')
    await page.getByRole('link', { name: 'Back to outline' }).click()
    await page.getByRole('combobox', { name: 'Status of Chapter 2' }).selectOption('revision')
    await row(page, 'Chapter 2').click()
    await page.getByRole('textbox', { name: 'Synopsis' }).fill('The storm arrives')
    await page.getByRole('radio', { name: 'Corkboard' }).check({ force: true })
    await expect(page.getByRole('list', { name: 'Manuscript outline' })).toContainText(
      'The storm arrives'
    )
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
      await page.getByRole('button', { name: 'Delete permanently' }).click()
      await expect(row(page, name)).toHaveCount(0)
    }
  })

  await verifyAndClose(first)

  const second = await launch()
  const expected = [
    'Chapter 2|revision|The storm arrives',
    'Chapter 1|draft|',
    'Chapter 1/Scene 1|draft|A letter\nA knock'
  ]

  await test.step('order, scene cards and fields survive a restart', async () => {
    await second.page.getByRole('button', { name: new RegExp(`^${STORY_TITLE}`) }).click()
    await expect(
      second.page.getByRole('link', { name: 'Scenes of Chapter 1: 1' })
    ).toBeVisible()
    expect(await savedManuscript(second.page, STORY_TITLE)).toEqual(expected)
    await expect(second.page.getByRole('radio', { name: 'Corkboard' })).toBeChecked()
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
    await createProject(page, 'Create your first project', /^Blank/, STORY_TITLE)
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
    await expect(page.locator('.ProseMirror [style]')).toHaveCount(0)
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
    await createProject(page, 'New project', /^Blank/, BLANK_TITLE)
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

test('finds, replaces and keeps the writer in view in both directions', async () => {
  const session = await launch()
  const { page } = session

  await test.step('a long chapter is prepared', async () => {
    await createProject(page, 'Create your first project', /^Blank/, STORY_TITLE)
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
    await createProject(page, 'Create your first project', /^Blank/, STORY_TITLE)
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('button', { name: 'New chapter' }).click()
    await page.getByRole('link', { name: 'Write Chapter 1' }).click()
    await textBox(page, 'Chapter 1').click()
    await page.keyboard.type('The first tide')
    await page.getByRole('button', { name: 'Scene plan' }).click()
    await page.getByRole('button', { name: 'Add scene' }).click()
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 1' })).toBeFocused()
    await page.keyboard.type('She waits on the pier')
    await shot(page, 'chapter-with-plan')
    await page.getByRole('link', { name: 'Back to outline' }).click()
  })

  await test.step('scene cards are planned on their own view and moved around', async () => {
    await page.getByRole('link', { name: 'Scenes of Chapter 1: 1' }).click()
    const sheet = page.getByRole('listitem', { name: 'Scene 1', exact: true })
    await sheet.getByRole('textbox', { name: 'Title of scene 1' }).fill('The pier')
    await sheet.getByRole('textbox', { name: 'Characters' }).fill('Mara')
    await sheet.getByRole('textbox', { name: 'Place' }).fill('Harbour')
    await sheet.getByRole('textbox', { name: 'Goal' }).fill('Meet the boat')
    await sheet.getByRole('combobox', { name: 'Status of scene 1' }).selectOption('ready')
    await sheet.getByRole('combobox', { name: 'Colour of scene 1' }).selectOption('blue')
    await page.getByRole('button', { name: 'Add scene' }).click()
    await expect(page.getByRole('textbox', { name: 'Scene 2, point 1' })).toBeFocused()
    await page.keyboard.type('The boat is late')
    await shot(page, 'scene-view')
    const handle = (number: number) => page.getByTitle(`Drag scene ${number}`)
    await handle(2).dragTo(sheet, { targetPosition: { x: 200, y: 8 } })
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 1' })).toHaveValue(
      'The boat is late'
    )
    const cards = () =>
      savedManuscript(page, STORY_TITLE).then((rows) =>
        rows.filter((entry) => entry.includes('Scene')).map((entry) => entry.replace(/Scene \d+\|draft\|/, ''))
      )
    await expect.poll(cards).toEqual(['Chapter 1/The boat is late', 'Chapter 1/She waits on the pier'])
    await handle(1).dragTo(page.getByRole('link', { name: 'Chapter 2, scenes: 0' }))
    await expect
      .poll(cards)
      .toEqual(['Chapter 1/She waits on the pier', 'Chapter 2/The boat is late'])
    await page.getByRole('link', { name: 'Chapter 2, scenes: 1' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Chapter 2' })).toBeVisible()
    await page.getByRole('combobox', { name: 'Move scene 1 to' }).selectOption('unplaced')
    await expect.poll(cards).toEqual(['Chapter 1/She waits on the pier', 'The boat is late'])
    await page.getByRole('link', { name: 'Unplaced scenes, scenes: 1' }).click()
    await expect(page.getByRole('textbox', { name: 'Scene 1, point 1' })).toHaveValue(
      'The boat is late'
    )
    await page.getByRole('searchbox', { name: 'Search scene cards' }).fill('mara')
    const results = page.getByRole('list', { name: 'Matching scene cards' })
    await expect(results.getByRole('link')).toHaveCount(1)
    await shot(page, 'scene-search')
    await results.getByRole('link').click()
    await expect(page.getByRole('textbox', { name: 'Title of scene 1' })).toBeFocused()
    await expect(page.getByRole('textbox', { name: 'Title of scene 1' })).toHaveValue('The pier')
    await page.emulateMedia({ colorScheme: 'dark' })
    await shot(page, 'scene-view-dark')
    await page.emulateMedia({ colorScheme: 'light' })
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

  await test.step('scene cards and unplaced scenes survive a restart', async () => {
    await again.page.getByRole('link', { name: 'Back to outline' }).click()
    await again.page.getByRole('link', { name: 'Scene cards', exact: true }).click()
    await expect(again.page.getByRole('textbox', { name: 'Place' })).toHaveValue('Harbour')
    await expect(again.page.getByRole('combobox', { name: 'Status of scene 1' })).toHaveValue(
      'ready'
    )
    await again.page.getByRole('link', { name: 'Unplaced scenes, scenes: 1' }).click()
    await expect(again.page.getByRole('textbox', { name: 'Scene 1, point 1' })).toHaveValue(
      'The boat is late'
    )
    await again.page.getByRole('button', { name: 'العربية' }).click()
    await expect(again.page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(again.page.getByRole('heading', { level: 2, name: 'مشاهد غير موزعة' })).toBeVisible()
    await shot(again.page, 'scene-view-arabic')
  })

  await verifyAndClose(again)
})

async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR) {
    await page.screenshot({ path: join(process.env.SHOTS_DIR, `${name}.png`) })
  }
}
