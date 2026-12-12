import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bootstrap } from './bootstrap'
import { openDatabase, type Db } from './db/db'
import { currentVersion, runMigrations, type Migration } from './db/migrate'
import { MIGRATIONS } from './db/migrations'

const FIXTURE = readFileSync(join(__dirname, 'db/fixtures/schema-1.sql'), 'utf8')
const PROJECT = '11111111-1111-4111-8111-111111111111'
const SCHEMA_2 = readFileSync(join(__dirname, 'db/fixtures/schema-2.sql'), 'utf8')
const SCHEMA_3 = readFileSync(join(__dirname, 'db/fixtures/schema-3.sql'), 'utf8')
const SCHEMA_4 = readFileSync(join(__dirname, 'db/fixtures/schema-4.sql'), 'utf8')
const SCHEMA_5 = readFileSync(join(__dirname, 'db/fixtures/schema-5.sql'), 'utf8')
const SCHEMA_6 = readFileSync(join(__dirname, 'db/fixtures/schema-6.sql'), 'utf8')
const SCHEMA_7 = readFileSync(join(__dirname, 'db/fixtures/schema-7.sql'), 'utf8')
const SCHEMA_8 = readFileSync(join(__dirname, 'db/fixtures/schema-8.sql'), 'utf8')
const NEXT = MIGRATIONS.length + 1
const CHILD_TABLES = ['entity_types', 'workspaces']

function shape(all: (sql: string) => unknown[]) {
  const tables = all("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name") as { name: string }[]
  return {
    tables: tables.map(({ name }) => [
      name,
      all(`PRAGMA table_info(${name})`),
      all(`PRAGMA foreign_key_list(${name})`)
    ]),
    others: (
      all('SELECT type, name, sql FROM sqlite_schema ORDER BY name') as {
        type: string
        name: string
        sql: string | null
      }[]
    )
      .filter((entry) => entry.name !== 'schema_migrations')
      .map((entry) => [entry.type, entry.name, entry.sql?.replace(/[\s"]+/g, ' ') ?? null])
  }
}

const rebuildProjects: Migration = {
  version: NEXT,
  name: 'rebuild projects',
  up(db) {
    db.exec(`
      CREATE TABLE projects_new (
        id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL, blueprint_id TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'en',
        settings TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        genre TEXT NOT NULL DEFAULT '', period TEXT NOT NULL DEFAULT '',
        target_words INTEGER NOT NULL DEFAULT 0, deadline TEXT NOT NULL DEFAULT '',
        last_chapter_id TEXT,
        page_size TEXT NOT NULL DEFAULT 'a4' CHECK (page_size IN ('a4', 'letter')),
        extra TEXT
      );
      INSERT INTO projects_new SELECT *, NULL FROM projects;
      DROP TABLE projects;
      ALTER TABLE projects_new RENAME TO projects;
    `)
  }
}

const breaking: Migration = {
  version: NEXT + 1,
  name: 'breaking',
  up() {
    throw new Error('boom')
  }
}

let folder: string
let opened: Db[]
let clock: number

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-upgrade-'))
  opened = []
  clock = 0
  const db = new DatabaseSync(join(folder, 'library.db'))
  db.exec(FIXTURE)
  db.close()
})

afterEach(() => {
  for (const db of opened) db.close()
  rmSync(folder, { recursive: true, force: true })
})

async function start(migrations: Migration[] = MIGRATIONS) {
  const now = () => new Date(2026, 10, 30, 12, 0, 0, clock++)
  const result = await bootstrap({ userDataDir: folder, migrations, now })
  if (result.ok) opened.push(result.db)
  return result
}

async function upgraded(migrations: Migration[] = MIGRATIONS) {
  const result = await start(migrations)
  if (!result.ok) throw new Error(`${result.kind}: ${result.detail}`)
  return result
}

function premigrate(): string[] {
  return readdirSync(join(folder, 'backups'))
    .filter((name) => name.startsWith('premigrate-'))
    .sort()
}

function count(db: Db, table: string): number {
  return db.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)!.n
}

function expectOriginalData(db: Db, entityTypes = 1): void {
  for (const table of ['projects', ...CHILD_TABLES, 'layout_templates', 'settings']) {
    expect(count(db, table)).toBe(table === 'entity_types' ? entityTypes : 1)
  }
  expect(db.get('SELECT title FROM projects')).toEqual({ title: 'رواية 😀' })
}

describe('upgrading a schema 1 library', () => {
  it('opens with every record readable by the services', async () => {
    const { db, services } = await upgraded()
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expectOriginalData(db)
    expect(services.projects.get(PROJECT).title).toBe('رواية 😀')
    expect(services.workspace.get(PROJECT).modules[0].label).toBe('Ideas')
    expect(services.settings.get().language).toBe('ar')
  })

  it('accepts writing for an existing project afterwards', async () => {
    const { db, services } = await upgraded()
    const { id } = services.manuscript.create(PROJECT, { typeKey: 'chapter', parentId: null, title: 'الفصل' })
    expect(services.manuscript.get(id)).toMatchObject({ title: 'الفصل', direction: 'rtl' })
    services.projects.delete(PROJECT)
    expect(count(db, 'items')).toBe(0)
    expect(count(db, 'items_fts')).toBe(0)
  })

  it('matches the schema that migration 1 creates', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(FIXTURE)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 1))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })

  it('rebuilds a parent table without losing child rows, and enforces links afterwards', async () => {
    const { db } = await upgraded([...MIGRATIONS, rebuildProjects])
    expectOriginalData(db)
    expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
    db.run('DELETE FROM projects')
    for (const table of CHILD_TABLES) expect(count(db, table)).toBe(0)
  })

  it('cancels the whole upgrade when a link would be left broken', async () => {
    const orphaning: Migration = {
      version: NEXT,
      name: 'orphaning',
      up(db) {
        db.exec('DELETE FROM projects')
      }
    }
    const result = await start([...MIGRATIONS, orphaning])
    expect(result).toMatchObject({ ok: false, kind: 'migration-failed' })
    const { db } = await upgraded()
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expectOriginalData(db)
  })

  it('cancels a rebuild that leaves empty child tables pointing at a missing table', async () => {
    const dangling: Migration = {
      version: NEXT,
      name: 'dangling',
      up(db) {
        db.exec(`
          DELETE FROM entity_types;
          DELETE FROM workspaces;
          ALTER TABLE projects RENAME TO projects_old;
          CREATE TABLE projects (id TEXT NOT NULL PRIMARY KEY);
          INSERT INTO projects SELECT id FROM projects_old;
          DROP TABLE projects_old;
        `)
      }
    }
    const result = await start([...MIGRATIONS, dangling])
    expect(result).toMatchObject({ ok: false, kind: 'migration-failed' })
    expect(result.ok ? '' : result.detail).toContain('projects_old')
    const { db } = await upgraded()
    expectOriginalData(db)
  })

  it('keeps the old version when a later step fails after an earlier one succeeded', async () => {
    const result = await start([...MIGRATIONS, rebuildProjects, breaking])
    expect(result).toMatchObject({ ok: false, kind: 'migration-failed', detail: 'boom' })
    const { db } = await upgraded()
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
    expect(db.all('PRAGMA table_info(projects)')).toHaveLength(14)
    expectOriginalData(db)
  })

  it('keeps the original backup through six failed launches and a success', async () => {
    const failing = [...MIGRATIONS, rebuildProjects, breaking]
    expect((await start(failing)).ok).toBe(false)
    const [original] = premigrate()
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await start(failing)).ok).toBe(false)
    expect(premigrate()).toHaveLength(2)
    expect(premigrate()).toContain(original)
    await upgraded([...MIGRATIONS, rebuildProjects])
    expect(premigrate()).toHaveLength(2)
    expect(premigrate()).toContain(original)
  })
})

describe('the frozen schema 2 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_2)
    db.close()
  })

  it('opens with its writing, links, tags and search index', async () => {
    const { db, services } = await upgraded()
    expectOriginalData(db, 2)
    const items = services.manuscript.list(PROJECT)
    expect(items.map((item) => [item.typeKey, item.title])).toEqual([
      ['chapter', 'Arrival'],
      ['scenegroup', 'Arrival'],
      ['scene', 'المشهد']
    ])
    expect(items[2].parentId).toBe(items[1].id)
    expect(services.manuscript.get(items[0].id)).toMatchObject({
      synopsis: 'She arrives',
      status: 'revision',
      wordCount: 5,
      body: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'The quiet harbour' }] },
          { type: 'horizontalRule' },
          { type: 'paragraph', content: [{ type: 'text', text: 'بَحْرٌ هادئ' }] }
        ]
      }
    })
    expect(services.manuscript.get(items[2].id)).toMatchObject({ wordCount: 0, body: null })
    expect(count(db, 'item_links')).toBe(0)
    expect(count(db, 'item_tags')).toBe(1)
    for (const query of ['harbour', 'هادي']) {
      expect(
        db.get<{ n: number }>('SELECT count(*) AS n FROM items_fts WHERE items_fts MATCH ?', query)!.n
      ).toBe(1)
    }
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 and 2 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_2)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 2))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 3 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_3)
    db.close()
  })

  it('moves its scene cards into labels and shows the scenario page', async () => {
    const { db, services } = await upgraded()
    const items = services.manuscript.list(PROJECT)
    expect(items.map((item) => [item.typeKey, item.title, item.parentId === null])).toEqual([
      ['chapter', 'Arrival', true],
      ['chapter', 'Departure', true],
      ['scenegroup', 'Arrival', true],
      ['scene', 'Scene 1', false],
      ['scene', 'Scene 2', false],
      ['scene', 'Scene 3', true]
    ])
    expect(services.manuscript.get(items[0].id)).toMatchObject({ wordCount: 3 })
    expect(items[3]).toMatchObject({ synopsis: 'A letter', place: 'Docks', colour: 'blue' })
    expect(items[5]).toMatchObject({ synopsis: 'Loose idea', boardX: null })
    expect(services.workspace.get(PROJECT).modules.map((entry) => entry.moduleId)).toEqual([
      'manuscript',
      'ideas',
      'plot',
      'notebook'
    ])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 3 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_3)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 3))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 4 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_4)
    db.close()
  })

  it('opens as a library of novels with nothing lost', async () => {
    const { db, services } = await upgraded()
    const items = services.manuscript.list(PROJECT)
    expect(items.map((item) => item.typeKey)).toEqual([
      'chapter',
      'chapter',
      'scenegroup',
      'scene',
      'event'
    ])
    expect(services.manuscript.freePage(PROJECT).wordCount).toBe(2)
    expect(services.library.overview()).toMatchObject({
      wordsToday: 0,
      streak: 0,
      novels: [{ title: 'Story', words: 4, chapters: 2, continueAt: { number: 1 }, cover: null }]
    })
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 4 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_4)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 4))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 5 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_5)
    db.close()
  })

  it('gains an empty inbox with nothing lost', async () => {
    const { db, services } = await upgraded()
    expect(services.library.overview()).toMatchObject({
      writer: { name: 'Sara' },
      novels: [{ title: 'Story', genre: 'Fantasy', words: 4, continueAt: { number: 2 } }]
    })
    expect(services.ideas.list()).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 5 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_5)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 5))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 6 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_6)
    db.close()
  })

  it('can keep and restore snapshots with nothing lost', async () => {
    const { db, services } = await upgraded()
    const chapter = services.manuscript.list(PROJECT)[0]
    expect(chapter).toMatchObject({ title: 'Arrival', wordCount: 3 })
    expect(services.ideas.list()).toMatchObject([{ text: 'A lighthouse' }])
    expect(services.snapshots.list(chapter.id)).toEqual([])
    const taken = services.snapshots.create(chapter.id, 'Before the storm')
    expect(services.snapshots.restore(taken.id).saved).toMatchObject({ wordCount: 3, gained: 0 })
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 6 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_6)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 6))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 7 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_7)
    db.close()
  })

  it('can keep to-dos and search the manuscript with nothing lost', async () => {
    const { db, services } = await upgraded()
    const chapter = services.manuscript.list(PROJECT)[0]
    expect(services.snapshots.list(chapter.id)).toMatchObject([{ name: 'Calm', wordCount: 3 }])
    expect(services.ideas.list()).toMatchObject([{ text: 'A lighthouse' }])
    expect(services.tasks.list(PROJECT)).toEqual([])
    services.tasks.add(PROJECT, 'Check the tides')
    expect(services.tasks.list(PROJECT)).toMatchObject([{ text: 'Check the tides', done: false }])
    expect(services.manuscript.search(PROJECT, 'harbour')).toMatchObject([
      { title: 'Arrival', number: 1, count: 1 }
    ])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 7 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_7)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 7))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('the frozen schema 8 library', () => {
  beforeEach(() => {
    rmSync(join(folder, 'library.db'))
    const db = new DatabaseSync(join(folder, 'library.db'))
    db.exec(SCHEMA_8)
    db.close()
  })

  it('can run writing sprints with nothing lost', async () => {
    const { db, services } = await upgraded()
    const chapter = services.manuscript.list(PROJECT)[0]
    expect(services.tasks.list(PROJECT)).toMatchObject([{ text: 'Check the tides' }])
    expect(services.snapshots.list(chapter.id)).toMatchObject([{ name: 'Calm', wordCount: 3 }])
    expect(services.sprints.list(PROJECT)).toEqual([])
    const sprint = services.sprints.start(PROJECT, { minutes: 5, targetWords: 100 })
    expect(services.sprints.finish(sprint.id)).toMatchObject({ words: 0 })
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(premigrate()).toHaveLength(1)
  })

  it('matches the schema that migrations 1 to 8 create', async () => {
    const frozen = new DatabaseSync(':memory:')
    frozen.exec(SCHEMA_8)
    const fresh = openDatabase(join(folder, 'fresh.db'))
    opened.push(fresh)
    await runMigrations(fresh, MIGRATIONS.slice(0, 8))
    expect(shape((sql) => fresh.all(sql))).toEqual(shape((sql) => frozen.prepare(sql).all()))
    frozen.close()
  })
})

describe('migration versions', () => {
  const step = (version: number): Migration => ({ version, name: `v${version}`, up() {} })

  it.each<[string, number[]]>([
    ['a duplicate', [1, 2, 2]],
    ['a gap', [1, 3]],
    ['a start above 1', [2, 3]],
    ['zero', [0, 1]],
    ['a negative number', [-1, 1]],
    ['a fraction', [1, 1.5]]
  ])('rejects %s before touching the library', async (_name, versions) => {
    const { db } = await upgraded()
    await expect(runMigrations(db, versions.map(step))).rejects.toThrow('Migration versions')
    expect(currentVersion(db)).toBe(MIGRATIONS.length)
  })

  it('ships consecutive versions', () => {
    expect(MIGRATIONS.map((migration) => migration.version)).toEqual(
      MIGRATIONS.map((_, index) => index + 1)
    )
  })
})
