import { _electron, expect, test, type Locator } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runRoot } from './run'

const ROOT = resolve(__dirname, '..')
const SCRIPT = join(ROOT, 'scripts', 'seed-sample.mjs')
const ELECTRON = createRequire(__filename)('electron') as unknown as string

function seed(folder: string): void {
  execFileSync(process.execPath, [SCRIPT, folder], { stdio: 'pipe', timeout: 600_000 })
}

test('fills an empty folder with sample novels that the app opens', async () => {
  test.setTimeout(900_000)
  const temporary = mkdtempSync(join(runRoot(), 'thewriter-sample-'))
  const data = join(temporary, 'sample-data')
  try {
    await test.step('a folder that already holds files is refused', async () => {
      const taken = join(temporary, 'taken')
      mkdirSync(taken)
      writeFileSync(join(taken, 'keep.txt'), 'mine')
      expect(() => seed(taken)).toThrow()
      expect(readdirSync(taken)).toEqual(['keep.txt'])
    })

    await test.step('every kind of content is created', async () => {
      seed(data)
      const db = new DatabaseSync(join(data, 'library.db'), { readOnly: true })
      const count = (sql: string) => Number(Object.values(db.prepare(sql).get()!)[0])
      const rows = (table: string) => count(`SELECT count(*) FROM ${table}`)
      const items = (where: string) => count(`SELECT count(*) FROM items WHERE ${where}`)
      expect(rows('projects')).toBe(2)
      expect(items("type_key = 'chapter' AND word_count > 700")).toBeGreaterThanOrEqual(6)
      expect(items("type_key = 'chapter' AND body_json LIKE '%pageBreak%'")).toBeGreaterThan(0)
      for (const type of ['scene', 'scenegroup', 'event', 'character', 'location', 'term']) {
        expect(items(`type_key = '${type}'`), type).toBeGreaterThan(0)
      }
      expect(items("kind = 'note' AND type_key = 'folder'")).toBeGreaterThan(1)
      expect(items("kind = 'note' AND body_json LIKE '%wikiLink%'")).toBeGreaterThan(3)
      for (const table of [
        'snapshots',
        'tasks',
        'sprints',
        'item_tags',
        'item_links',
        'item_images',
        'assets',
        'plot_marks',
        'plot_mark_items',
        'story_places',
        'idea_cards',
        'idea_links',
        'writing_day_chapters',
        'tracks',
        'playlist_tracks',
        'layout_templates',
        'note_filings',
        'note_sources'
      ]) {
        expect(rows(table), table).toBeGreaterThan(0)
      }
      expect(rows('writing_days')).toBeGreaterThan(60)
      db.close()
      expect(readdirSync(join(data, 'assets', 'music')).length).toBeGreaterThanOrEqual(3)
    })

    await test.step('the app opens the folder with both novels and no errors', async () => {
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] =>
            entry[1] !== undefined &&
            !['ELECTRON_RENDERER_URL', 'ELECTRON_RUN_AS_NODE'].includes(entry[0])
        )
      )
      const app = await _electron.launch({
        executablePath: ELECTRON,
        args: [ROOT],
        env: { ...env, THEWRITER_HEADLESS: '1', THEWRITER_USER_DATA: data }
      })
      try {
        const page = await app.firstWindow()
        const problems: string[] = []
        page.on('console', (message) => {
          if (message.type() === 'error') problems.push(message.text())
        })
        await page.reload()
        await expect(page.locator('li.novel').filter({ hasText: 'Lamplighter' })).toBeVisible()
        await expect(page.locator('li.novel').filter({ hasText: 'المنارة' })).toBeVisible()
        await expect(page.getByText(/Streak in days: [1-9]/)).toBeVisible()
        expect(problems).toEqual([])

        await page
          .locator('li.novel')
          .filter({ hasText: 'Lamplighter' })
          .locator('a')
          .first()
          .click()
        await page.getByRole('button', { name: 'Menu', exact: true }).click()
        const settings = page
          .getByRole('dialog')
          .getByRole('link', { name: 'Settings', exact: true })
        const templates = page.getByRole('dialog').getByRole('button', { name: 'Templates' })
        const gap = async (above: Locator, below: Locator) => {
          const first = (await above.boundingBox())!
          return (await below.boundingBox())!.y - first.y - first.height
        }
        expect(await gap(templates, settings)).toBeGreaterThanOrEqual(8)
        const go = async (section: string) => {
          await page.getByRole('dialog').getByRole('link', { name: section, exact: true }).click()
        }
        const menu = async (section: string) => {
          await page.getByRole('button', { name: 'Menu', exact: true }).click()
          await go(section)
        }

        await go('Notes')
        const notes = page.getByRole('list', { name: 'All notes' })
        await page.getByRole('combobox', { name: 'Show' }).selectOption('none')
        await expect(notes.getByRole('button', { name: 'Fog words' })).toBeVisible()
        await expect(notes.getByRole('button', { name: 'Questions' })).toHaveCount(0)
        await page.getByRole('combobox', { name: 'Show' }).selectOption('all')
        await notes.getByRole('button', { name: 'Fog words' }).click()
        await page.getByRole('combobox', { name: 'File under…' }).selectOption({ label: 'Saltmere' })
        await expect(page.getByRole('button', { name: 'Remove from Saltmere' })).toBeVisible()
        await page.getByRole('combobox', { name: 'File under…' }).selectOption('new:location')
        await page.getByRole('textbox', { name: 'Name of the new place' }).fill('Fog Steps')
        await page.getByRole('textbox', { name: 'Name of the new place' }).press('Enter')
        await expect(page.getByRole('button', { name: 'Remove from Fog Steps' })).toBeVisible()
        expect(
          await page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue('--sheet').trim()
          )
        ).toBe('#F2EFE6')
        await page.getByRole('button', { name: 'Notes graph' }).click()
        await expect(page.getByRole('group', { name: 'Notes graph' })).toBeVisible()

        await menu('Story bible')
        await page.getByRole('tab', { name: /Places/ }).click()
        await page.getByRole('link', { name: 'Saltmere', exact: true }).first().click()
        await page.getByRole('tab', { name: /Notes/ }).click()
        await page.getByRole('button', { name: 'Fog words' }).click()
        await page.getByRole('button', { name: 'Remove from this profile' }).click()
        await expect(page.getByRole('button', { name: 'Fog words' })).toHaveCount(0)

        await menu('Scenario')
        await page.getByRole('radiogroup').getByTitle('Free board').click()
        const lines = page.locator('.event-arrows path.event-arrow')
        await expect(lines).toHaveCount(3)
        const before = await lines.first().getAttribute('d')
        const handle = page.getByRole('button', { name: 'Move event 1' })
        await handle.focus()
        await page.keyboard.press('ArrowDown')
        await expect.poll(() => lines.first().getAttribute('d')).not.toBe(before)

        await menu('Ideas')
        await page.getByRole('button', { name: 'Board', exact: true }).click()
        const board = page.locator('.board-scroll')
        const space = (await board.boundingBox())!
        const window_ = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        expect(space.width).toBeGreaterThan(window_.width * 0.85)
        expect(space.height).toBeGreaterThan(window_.height * 0.55)
        const card = page.getByRole('button', { name: /^The town votes/ })
        const start = (await card.boundingBox())!
        await page.mouse.move(start.x + 20, start.y + 10)
        await page.mouse.down()
        await page.mouse.move(start.x + 140, start.y + 90, { steps: 8 })
        await page.mouse.up()
        await expect
          .poll(async () => Math.abs((await card.boundingBox())!.x - start.x - 120))
          .toBeLessThan(3)
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await page.mouse.move(space.x + space.width - 60, space.y + 12)
        await page.mouse.down()
        await page.mouse.move(space.x + space.width - 260, space.y + 12, { steps: 4 })
        await page.mouse.up()
        expect(await board.evaluate((element) => element.scrollLeft)).toBeGreaterThan(100)

        await menu('Manuscript')
        await page.getByRole('button', { name: 'Export', exact: true }).click()
        const box = (name: string) => page.getByRole('combobox', { name })
        expect(await gap(box('Format'), box('Content'))).toBeGreaterThanOrEqual(8)
        const left = async (name: string) => (await box(name).boundingBox())!.x
        expect(await left('Format')).toBe(await left('Content'))
      } finally {
        await app.close()
      }
    })
  } finally {
    rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
