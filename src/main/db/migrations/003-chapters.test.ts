import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DocNode } from '@shared/types'
import { openDatabase, type Db } from '../db'
import { runMigrations } from '../migrate'
import { ItemsRepo } from '../../repos/itemsRepo'
import { MIGRATIONS } from './index'

const NOW = '2026-11-30T10:00:00.000Z'
const BREAK = { type: 'horizontalRule' }

let folder: string
let db: Db
let items: ItemsRepo

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'thewriter-chapters-'))
  db = openDatabase(join(folder, 'library.db'))
  await runMigrations(db, MIGRATIONS.slice(0, 2))
  items = new ItemsRepo(db)
  db.run(
    'INSERT INTO projects (id, title, blueprint_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    'p',
    'Book',
    'novel',
    NOW,
    NOW
  )
})

afterEach(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

const paragraph = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] })

function add(
  id: string,
  typeKey: string,
  parentId: string | null,
  position: number,
  options: {
    title?: string
    text?: string
    fields?: Record<string, string>
    direction?: 'ltr' | 'rtl'
  } = {}
): void {
  items.insert({
    id,
    projectId: 'p',
    kind: 'manuscript',
    typeKey,
    parentId,
    position,
    title: options.title ?? id,
    attributes: JSON.stringify({
      status: 'draft',
      synopsis: '',
      purpose: '',
      emotionalGoal: '',
      ...options.fields
    }),
    direction: options.direction ?? 'ltr',
    wordCount: 0,
    createdAt: NOW,
    updatedAt: NOW
  })
  if (options.text !== undefined) {
    items.saveBody(id, {
      json: JSON.stringify({ type: 'doc', content: [paragraph(options.text)] }),
      text: options.text,
      wordCount: options.text.split(' ').filter(Boolean).length,
      updatedAt: NOW
    })
  }
}

const upgrade = () => runMigrations(db, MIGRATIONS.slice(0, 3))

function chapters(): string[] {
  return items.childIds('p', 'manuscript', null)
}

function fields(id: string): Record<string, string> {
  return JSON.parse(items.find(id)!.attributes) as Record<string, string>
}

const bodyOf = (id: string) => JSON.parse(items.body(id) ?? 'null') as DocNode | null

describe('migration 3, chapters', () => {
  it('flattens parts into one chapter list in reading order', async () => {
    add('loose', 'chapter', null, 0)
    add('partA', 'part', null, 1)
    add('a2', 'chapter', 'partA', 1)
    add('a1', 'chapter', 'partA', 0)
    add('partB', 'part', null, 2)
    add('b1', 'chapter', 'partB', 0)
    add('last', 'chapter', null, 3)
    await upgrade()
    expect(chapters()).toEqual(['loose', 'a1', 'a2', 'b1', 'last'])
    expect(chapters().map((id) => items.find(id)!.position)).toEqual([0, 1, 2, 3, 4])
    expect(db.all("SELECT id FROM items WHERE type_key = 'part'")).toEqual([])
  })

  it('joins scene text into its chapter in order, with breaks, and empties the scenes', async () => {
    add('c', 'chapter', null, 0, { text: 'Opening words' })
    add('second', 'scene', 'c', 1, { text: 'then more' })
    add('first', 'scene', 'c', 0, { text: 'first scene' })
    add('empty', 'scene', 'c', 2, { text: '' })
    await upgrade()
    expect(bodyOf('c')).toEqual({
      type: 'doc',
      content: [paragraph('Opening words'), BREAK, paragraph('first scene'), BREAK, paragraph('then more')]
    })
    expect(items.find('c')!.wordCount).toBe(6)
    expect(items.search('p', 'scene')).toEqual(['c'])
    for (const id of ['first', 'second', 'empty']) {
      expect(items.body(id)).toBeNull()
      expect(items.find(id)!.wordCount).toBe(0)
    }
    expect(items.childIds('p', 'manuscript', 'c')).toEqual(['first', 'second', 'empty'])
  })

  it('gives an empty chapter its scene text without a leading break', async () => {
    add('c', 'chapter', null, 0)
    add('s', 'scene', 'c', 0, { text: 'only this' })
    await upgrade()
    expect(bodyOf('c')).toEqual({ type: 'doc', content: [paragraph('only this')] })
  })

  it('takes the direction of the scenes when the chapter had no text of its own', async () => {
    add('empty', 'chapter', null, 0)
    add('a', 'scene', 'empty', 0, { text: 'بحر', direction: 'rtl' })
    add('b', 'scene', 'empty', 1, { text: 'هادئ', direction: 'rtl' })
    add('mixed', 'chapter', null, 1)
    add('c', 'scene', 'mixed', 0, { text: 'بحر', direction: 'rtl' })
    add('d', 'scene', 'mixed', 1, { text: 'sea' })
    add('written', 'chapter', null, 2, { text: 'sea' })
    add('e', 'scene', 'written', 0, { text: 'بحر', direction: 'rtl' })
    await upgrade()
    expect(items.find('empty')!.direction).toBe('rtl')
    expect(items.find('mixed')!.direction).toBe('ltr')
    expect(items.find('written')!.direction).toBe('ltr')
  })

  it('leaves a chapter without scene text exactly as it was', async () => {
    add('c', 'chapter', null, 0, { text: 'kept' })
    add('s', 'scene', 'c', 0)
    const before = items.body('c')
    await upgrade()
    expect(items.body('c')).toBe(before)
  })

  it('turns a scene title and notes into bullet points, skipping default titles', async () => {
    add('c', 'chapter', null, 0)
    add('named', 'scene', 'c', 0, {
      title: 'The duel',
      fields: { synopsis: 'They meet\nSwords drawn', purpose: 'Raise stakes', emotionalGoal: 'Fear' }
    })
    add('plain', 'scene', 'c', 1, { title: 'Scene 2' })
    add('arabic', 'scene', 'c', 2, { title: 'المشهد 3', fields: { synopsis: 'لقاء' } })
    await upgrade()
    expect(fields('named')).toMatchObject({
      synopsis: 'The duel\nThey meet\nSwords drawn\nRaise stakes\nFear',
      purpose: '',
      emotionalGoal: ''
    })
    expect(fields('plain').synopsis).toBe('')
    expect(fields('arabic').synopsis).toBe('لقاء')
  })

  it('keeps notes written on a part', async () => {
    add('part', 'part', null, 0, { title: 'Act One', fields: { synopsis: 'The setup' } })
    add('c', 'chapter', 'part', 0, { fields: { synopsis: 'Arrival' } })
    add('lonely', 'part', null, 1, { title: 'Act Two', fields: { purpose: 'To plan' } })
    await upgrade()
    expect(fields('c').synopsis).toBe('Act One: The setup\nArrival')
    expect(items.find('lonely')).toMatchObject({ typeKey: 'chapter', parentId: null, position: 1 })
    expect(fields('lonely').synopsis).toBe('To plan')
  })

  it('removes the tags and links of removed parts and leaves no broken link', async () => {
    add('part', 'part', null, 0)
    add('c', 'chapter', 'part', 0)
    db.run("INSERT INTO item_tags (item_id, tag, search_tag) VALUES ('part', 'x', 'x')")
    db.run("INSERT INTO item_links (source_id, target_id, kind, label) VALUES ('c', 'part', 'relation', 'r')")
    await upgrade()
    expect(db.all('SELECT * FROM item_tags')).toEqual([])
    expect(db.all('SELECT * FROM item_links')).toEqual([])
    expect(db.all('PRAGMA foreign_key_check')).toEqual([])
    expect(db.all('SELECT rowid FROM items_fts')).toHaveLength(1)
  })

  it('leaves notes and other kinds alone', async () => {
    items.insert({
      id: 'n',
      projectId: 'p',
      kind: 'note',
      typeKey: 'note',
      parentId: null,
      position: 0,
      title: 'Note',
      attributes: '{}',
      direction: 'ltr',
      wordCount: 0,
      createdAt: NOW,
      updatedAt: NOW
    })
    await upgrade()
    expect(items.find('n')).toMatchObject({ kind: 'note', typeKey: 'note' })
  })
})
