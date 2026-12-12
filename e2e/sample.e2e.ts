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
        'layout_templates'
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
        const manuscript = page
          .getByRole('dialog')
          .getByRole('link', { name: 'Manuscript', exact: true })
        const settings = page
          .getByRole('dialog')
          .getByRole('link', { name: 'Settings', exact: true })
        const templates = page.getByRole('dialog').getByRole('button', { name: 'Templates' })
        const gap = async (above: Locator, below: Locator) => {
          const first = (await above.boundingBox())!
          return (await below.boundingBox())!.y - first.y - first.height
        }
        expect(await gap(templates, settings)).toBeGreaterThanOrEqual(8)
        await manuscript.click()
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
