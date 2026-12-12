import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../db'
import { runMigrations } from '../migrate'
import { MIGRATIONS } from './index'

let folder: string
let db: Db

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-schema-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS)
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const NOW = '2026-11-24T10:00:00.000Z'

function addProject(id: string): void {
  db.run(
    'INSERT INTO projects (id, title, blueprint_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id,
    'رواية',
    'novel',
    NOW,
    NOW
  )
}

function addEntityType(projectId: string, key: string): void {
  db.run(
    'INSERT INTO entity_types (project_id, key, label_key, icon) VALUES (?, ?, ?, ?)',
    projectId,
    key,
    `entityType.${key}.label`,
    'user'
  )
}

function addWorkspace(projectId: string): void {
  db.run('INSERT INTO workspaces (project_id, layout, updated_at) VALUES (?, ?, ?)', projectId, '{}', NOW)
}

function owners(table: 'entity_types' | 'workspaces'): string[] {
  return db
    .all<{ project_id: string }>(`SELECT project_id FROM ${table} ORDER BY project_id`)
    .map((row) => row.project_id)
}

function columns(table: string): string[] {
  return db
    .all<{ name: string; type: string; notnull: number; dflt_value: string | null; pk: number }>(
      `PRAGMA table_info(${table})`
    )
    .map((column) =>
      [
        column.name,
        column.type,
        column.notnull ? 'NOT NULL' : '',
        column.dflt_value === null ? '' : `DEFAULT ${column.dflt_value}`,
        column.pk ? `PK${column.pk}` : ''
      ]
        .filter(Boolean)
        .join(' ')
    )
}

describe('MIGRATIONS', () => {
  it('lists the migrations in order', () => {
    expect(MIGRATIONS.map(({ version, name }) => ({ version, name }))).toEqual([
      { version: 1, name: 'core' },
      { version: 2, name: 'items' },
      { version: 3, name: 'chapters' },
      { version: 4, name: 'scenario' },
      { version: 5, name: 'library' },
      { version: 6, name: 'ideas' },
      { version: 7, name: 'snapshots' },
      { version: 8, name: 'tasks' },
      { version: 9, name: 'sprints' },
      { version: 10, name: 'images' },
      { version: 11, name: 'plot' },
      { version: 12, name: 'idea-board' },
      { version: 13, name: 'day-chapters' },
      { version: 14, name: 'music' },
      { version: 15, name: 'music-details' },
      { version: 16, name: 'page-setup' },
      { version: 17, name: 'general-notes' }
    ])
  })

  it.each<[string, string[]]>([
    [
      'projects',
      [
        'id TEXT NOT NULL PK1',
        'title TEXT NOT NULL',
        'blueprint_id TEXT NOT NULL',
        "summary TEXT NOT NULL DEFAULT ''",
        "language TEXT NOT NULL DEFAULT 'en'",
        "settings TEXT NOT NULL DEFAULT '{}'",
        'created_at TEXT NOT NULL',
        'updated_at TEXT NOT NULL',
        "genre TEXT NOT NULL DEFAULT ''",
        "period TEXT NOT NULL DEFAULT ''",
        'target_words INTEGER NOT NULL DEFAULT 0',
        "deadline TEXT NOT NULL DEFAULT ''",
        'last_chapter_id TEXT',
        "page_size TEXT NOT NULL DEFAULT 'a4'"
      ]
    ],
    [
      'entity_types',
      [
        'project_id TEXT NOT NULL PK1',
        'key TEXT NOT NULL PK2',
        'label_key TEXT NOT NULL',
        'icon TEXT NOT NULL',
        'parent_key TEXT',
        "fields TEXT NOT NULL DEFAULT '[]'"
      ]
    ],
    ['workspaces', ['project_id TEXT NOT NULL PK1', 'layout TEXT NOT NULL', 'updated_at TEXT NOT NULL']],
    [
      'layout_templates',
      ['id TEXT NOT NULL PK1', 'name TEXT NOT NULL', 'layout TEXT NOT NULL', 'created_at TEXT NOT NULL']
    ],
    ['settings', ['key TEXT NOT NULL PK1', 'value TEXT NOT NULL']],
    [
      'ideas',
      [
        'id TEXT NOT NULL PK1',
        'project_id TEXT',
        'text TEXT NOT NULL',
        'created_at TEXT NOT NULL',
        'updated_at TEXT NOT NULL'
      ]
    ],
    [
      'tasks',
      [
        'seq INTEGER PK1',
        'id TEXT NOT NULL',
        'project_id TEXT NOT NULL',
        'text TEXT NOT NULL',
        'done INTEGER NOT NULL DEFAULT 0',
        'created_at TEXT NOT NULL',
        'updated_at TEXT NOT NULL'
      ]
    ],
    [
      'sprints',
      [
        'seq INTEGER PK1',
        'id TEXT NOT NULL',
        'project_id TEXT NOT NULL',
        'started_at TEXT NOT NULL',
        'seconds INTEGER NOT NULL',
        'target_words INTEGER NOT NULL',
        'words INTEGER NOT NULL DEFAULT 0',
        'seen_at TEXT NOT NULL',
        'ended_at TEXT'
      ]
    ],
    [
      'snapshots',
      [
        'seq INTEGER PK1',
        'id TEXT NOT NULL',
        'item_id TEXT NOT NULL',
        'kind TEXT NOT NULL',
        'name TEXT NOT NULL',
        'body_json TEXT NOT NULL',
        'word_count INTEGER NOT NULL',
        'created_at TEXT NOT NULL'
      ]
    ],
    [
      'items',
      [
        'seq INTEGER PK1',
        'id TEXT NOT NULL',
        'project_id TEXT NOT NULL',
        'kind TEXT NOT NULL',
        'type_key TEXT NOT NULL',
        'parent_id TEXT',
        'position INTEGER NOT NULL DEFAULT 0',
        'title TEXT NOT NULL',
        "attributes TEXT NOT NULL DEFAULT '{}'",
        "direction TEXT NOT NULL DEFAULT 'ltr'",
        'word_count INTEGER NOT NULL DEFAULT 0',
        'created_at TEXT NOT NULL',
        'updated_at TEXT NOT NULL',
        "search_title TEXT NOT NULL DEFAULT ''",
        'body_json TEXT',
        "body_text TEXT NOT NULL DEFAULT ''",
        "search_body TEXT NOT NULL DEFAULT ''"
      ]
    ],
    [
      'item_tags',
      [
        'item_id TEXT NOT NULL PK1',
        'tag TEXT NOT NULL PK2',
        'search_tag TEXT NOT NULL',
        "source TEXT NOT NULL DEFAULT 'manual' PK3"
      ]
    ],
    [
      'item_links',
      [
        'source_id TEXT NOT NULL PK1',
        'target_id TEXT NOT NULL PK2',
        'kind TEXT NOT NULL PK3',
        "label TEXT NOT NULL DEFAULT '' PK4"
      ]
    ]
  ])('creates the %s table', (table, expected) => {
    expect(columns(table)).toEqual(expected)
  })

  it('deletes the entity types and workspace of a deleted project only', () => {
    for (const id of ['gone', 'kept']) {
      addProject(id)
      addEntityType(id, 'character')
      addWorkspace(id)
    }

    db.run('DELETE FROM projects WHERE id = ?', 'gone')

    expect(owners('entity_types')).toEqual(['kept'])
    expect(owners('workspaces')).toEqual(['kept'])
  })

  it('refuses an entity type for a missing project', () => {
    expect(() => addEntityType('missing', 'character')).toThrow('FOREIGN KEY')
  })

  it('refuses a workspace for a missing project', () => {
    expect(() => addWorkspace('missing')).toThrow('FOREIGN KEY')
  })

  it('keeps entity type keys unique within a project only', () => {
    addProject('first')
    addProject('second')
    addEntityType('first', 'character')
    addEntityType('second', 'character')
    expect(() => addEntityType('first', 'character')).toThrow('UNIQUE')
  })

  it('changes nothing when run again', async () => {
    addProject('kept')
    await expect(runMigrations(db, MIGRATIONS)).resolves.toEqual({ from: 17, to: 17 })
    expect(db.all('SELECT id FROM projects')).toEqual([{ id: 'kept' }])
  })
})

function addItem(id: string, projectId: string, parentId: string | null = null, extra: Record<string, string> = {}): void {
  db.run(
    'INSERT INTO items (id, project_id, kind, type_key, parent_id, title, direction, search_title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    projectId,
    extra.kind ?? 'manuscript',
    'chapter',
    parentId,
    id,
    extra.direction ?? 'ltr',
    id,
    NOW,
    NOW
  )
}

function addTag(itemId: string, tag: string): void {
  db.run('INSERT INTO item_tags (item_id, tag, search_tag) VALUES (?, ?, ?)', itemId, tag, tag)
}

function addLink(source: string, target: string, kind = 'relation'): void {
  db.run('INSERT INTO item_links (source_id, target_id, kind) VALUES (?, ?, ?)', source, target, kind)
}

function values(table: string, column: string): unknown[] {
  return db
    .all<{ value: unknown }>(`SELECT ${column} AS value FROM ${table} ORDER BY 1`)
    .map((row) => row.value)
}

function matches(word: string): number {
  return db.get<{ n: number }>('SELECT count(*) AS n FROM items_fts WHERE items_fts MATCH ?', word)!.n
}

describe('items schema', () => {
  beforeEach(() => {
    addProject('p')
    addProject('q')
    addItem('part', 'p')
    addItem('chapter', 'p', 'part')
    addItem('scene', 'p', 'chapter')
    addItem('other', 'q')
    addTag('scene', 'storm')
    addTag('other', 'calm')
    addLink('scene', 'part')
    addLink('chapter', 'scene', 'mention')
  })

  it('deletes a whole subtree with its tags, links and search rows', () => {
    db.run('DELETE FROM items WHERE id = ?', 'part')

    expect(values('items', 'id')).toEqual(['other'])
    expect(values('item_tags', 'item_id')).toEqual(['other'])
    expect(values('item_links', 'source_id')).toEqual([])
    expect(values('items_fts', 'title')).toEqual(['other'])
    expect(matches('storm')).toBe(0)
    expect(matches('calm')).toBe(1)
  })

  it('deletes everything of a deleted project only', () => {
    db.run('DELETE FROM projects WHERE id = ?', 'p')

    expect(values('items', 'id')).toEqual(['other'])
    expect(values('item_tags', 'item_id')).toEqual(['other'])
    expect(values('item_links', 'source_id')).toEqual([])
    expect(values('items_fts', 'title')).toEqual(['other'])
  })

  it('removes a link when its target goes', () => {
    db.run('DELETE FROM items WHERE id = ?', 'scene')
    expect(values('item_links', 'source_id')).toEqual([])
    expect(values('items', 'id')).toEqual(['chapter', 'other', 'part'])
  })

  it('refuses a parent from another project', () => {
    expect(() => addItem('stray', 'q', 'part')).toThrow('FOREIGN KEY')
  })

  it('refuses unknown kinds and directions, and a link to itself', () => {
    expect(() => addItem('a', 'p', null, { kind: 'poem' })).toThrow('CHECK')
    expect(() => addItem('b', 'p', null, { direction: 'up' })).toThrow('CHECK')
    expect(() => addLink('part', 'chapter', 'friend')).toThrow('CHECK')
    expect(() => addLink('part', 'part')).toThrow('CHECK')
  })

  it('keeps the search index in step with titles, text and tags', () => {
    db.run("UPDATE items SET search_title = 'harbour', search_body = 'lantern' WHERE id = 'scene'")
    expect(matches('harbour')).toBe(1)
    expect(matches('lantern')).toBe(1)
    expect(matches('scene')).toBe(0)

    db.run("UPDATE item_tags SET search_tag = 'thunder' WHERE item_id = 'scene'")
    expect(matches('storm')).toBe(0)
    expect(matches('thunder')).toBe(1)

    db.run("DELETE FROM item_tags WHERE item_id = 'scene'")
    expect(matches('thunder')).toBe(0)
    expect(matches('harbour')).toBe(1)
  })

  it('keeps search rows attached to their items after the file is compacted', () => {
    db.run('DELETE FROM items WHERE id = ?', 'part')
    addItem('later', 'p')
    db.exec('VACUUM')
    const found = db.all<{ id: string }>(
      "SELECT items.id AS id FROM items_fts JOIN items ON items.seq = items_fts.rowid WHERE items_fts MATCH 'later'"
    )
    expect(found.map((row) => row.id)).toEqual(['later'])
  })
})
