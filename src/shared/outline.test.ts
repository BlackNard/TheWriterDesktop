import { describe, expect, it } from 'vitest'
import { branchIds, chaptersOf, childrenOf, dropPlace, stepPlace, unplacedOf, wordsWithin } from './outline'
import type { ManuscriptItem, ManuscriptType } from './types'

function item(
  id: string,
  typeKey: ManuscriptType,
  parentId: string | null,
  position: number,
  wordCount = 0
): ManuscriptItem {
  return {
    id,
    projectId: 'p',
    typeKey,
    parentId,
    position,
    title: id,
    status: 'draft',
    synopsis: '',
    purpose: '',
    emotionalGoal: '',
    heading: '',
    characters: '',
    place: '',
    time: '',
    goal: '',
    conflict: '',
    outcome: '',
    readiness: 'idea',
    colour: 'none',
    direction: 'ltr',
    wordCount,
    createdAt: '',
    updatedAt: ''
  }
}

const items = [
  item('one', 'chapter', null, 0, 10),
  item('sceneA', 'scene', 'one', 0),
  item('sceneB', 'scene', 'one', 1),
  item('two', 'chapter', null, 1, 20),
  item('three', 'chapter', null, 2, 100)
]

const ids = (list: ManuscriptItem[]) => list.map((entry) => entry.id)

describe('reading the tree', () => {
  it('finds children in order', () => {
    expect(ids(childrenOf([...items].reverse(), null))).toEqual(['one', 'two', 'three'])
    expect(ids(childrenOf(items, 'one'))).toEqual(['sceneA', 'sceneB'])
  })

  it('lists a branch and adds up its words', () => {
    expect(branchIds(items, 'one')).toEqual(['one', 'sceneA', 'sceneB'])
    expect(wordsWithin(items, 'one')).toBe(10)
    expect(wordsWithin(items, null)).toBe(130)
  })
})

describe('chapters and unplaced scenes', () => {
  const mixed = [
    item('one', 'chapter', null, 0),
    item('loose', 'scene', null, 1),
    item('two', 'chapter', null, 2),
    item('spare', 'scene', null, 3)
  ]

  it('tells them apart', () => {
    expect(ids(chaptersOf(mixed))).toEqual(['one', 'two'])
    expect(ids(unplacedOf(mixed))).toEqual(['loose', 'spare'])
  })

  it('steps over the other kind', () => {
    expect(stepPlace(mixed, 'two', -1)).toEqual({ parentId: null, index: 0 })
    expect(stepPlace(mixed, 'one', 1)).toEqual({ parentId: null, index: 2 })
    expect(stepPlace(mixed, 'spare', -1)).toEqual({ parentId: null, index: 1 })
    expect(stepPlace(mixed, 'loose', -1)).toBeNull()
  })
})

describe('dropPlace', () => {
  it.each<[string, string, 'before' | 'inside' | 'after', { parentId: string | null; index: number } | null]>([
    ['two', 'one', 'before', { parentId: null, index: 0 }],
    ['one', 'two', 'after', { parentId: null, index: 1 }],
    ['sceneB', 'sceneA', 'before', { parentId: 'one', index: 0 }],
    ['sceneA', 'two', 'inside', { parentId: 'two', index: 0 }],
    ['one', 'one', 'before', null],
    ['one', 'two', 'inside', null],
    ['one', 'sceneA', 'before', null],
    ['sceneA', 'two', 'before', { parentId: null, index: 1 }],
    ['two', 'one', 'after', null],
    ['missing', 'one', 'before', null]
  ])('puts %s %s of %s', (dragged, target, zone, expected) => {
    expect(dropPlace(items, dragged, target, zone)).toEqual(expected)
  })
})

describe('stepPlace', () => {
  it('moves one step among siblings and stops at the ends', () => {
    expect(stepPlace(items, 'two', -1)).toEqual({ parentId: null, index: 0 })
    expect(stepPlace(items, 'sceneA', 1)).toEqual({ parentId: 'one', index: 1 })
    expect(stepPlace(items, 'one', -1)).toBeNull()
    expect(stepPlace(items, 'three', 1)).toBeNull()
  })
})
