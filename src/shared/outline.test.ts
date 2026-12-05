import { describe, expect, it } from 'vitest'
import {
  branchIds,
  chaptersOf,
  childrenOf,
  dropPlace,
  eventsOf,
  sequenceOf,
  stepPlace,
  wordsWithin,
  movedItems
} from './outline'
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
    boardX: null,
    boardY: null,
    direction: 'ltr',
    wordCount,
    createdAt: '',
    updatedAt: ''
  }
}

const items = [
  item('one', 'chapter', null, 0, 10),
  item('sceneA', 'scene', 'group', 0),
  item('sceneB', 'scene', 'group', 1),
  item('two', 'chapter', null, 1, 20),
  item('three', 'chapter', null, 2, 100),
  item('group', 'scenegroup', null, 3)
]

const ids = (list: ManuscriptItem[]) => list.map((entry) => entry.id)

describe('reading the tree', () => {
  it('finds children in order', () => {
    expect(ids(childrenOf([...items].reverse(), null))).toEqual(['one', 'two', 'three', 'group'])
    expect(ids(childrenOf(items, 'group'))).toEqual(['sceneA', 'sceneB'])
  })

  it('lists a branch and adds up its words', () => {
    expect(branchIds(items, 'group')).toEqual(['group', 'sceneA', 'sceneB'])
    expect(wordsWithin(items, 'one')).toBe(10)
    expect(wordsWithin(items, null)).toBe(130)
  })
})

describe('chapters, scenes and events', () => {
  const mixed = [
    item('one', 'chapter', null, 0),
    item('loose', 'scene', null, 1),
    item('two', 'chapter', null, 2),
    item('act', 'scenegroup', null, 3),
    item('flood', 'event', null, 4),
    item('spare', 'scene', null, 5),
    item('fire', 'event', null, 6)
  ]

  it('tells them apart', () => {
    expect(ids(chaptersOf(mixed))).toEqual(['one', 'two'])
    expect(ids(sequenceOf(mixed))).toEqual(['loose', 'act', 'spare'])
    expect(ids(eventsOf(mixed))).toEqual(['flood', 'fire'])
  })

  it('steps over the other kinds', () => {
    expect(stepPlace(mixed, 'two', -1)).toEqual({ parentId: null, index: 0 })
    expect(stepPlace(mixed, 'act', -1)).toEqual({ parentId: null, index: 1 })
    expect(stepPlace(mixed, 'spare', -1)).toEqual({ parentId: null, index: 3 })
    expect(stepPlace(mixed, 'fire', -1)).toEqual({ parentId: null, index: 4 })
    expect(stepPlace(mixed, 'loose', -1)).toBeNull()
  })
})

describe('dropPlace', () => {
  it.each<[string, string, 'before' | 'inside' | 'after', { parentId: string | null; index: number } | null]>([
    ['two', 'one', 'before', { parentId: null, index: 0 }],
    ['one', 'two', 'after', { parentId: null, index: 1 }],
    ['sceneB', 'sceneA', 'before', { parentId: 'group', index: 0 }],
    ['sceneA', 'two', 'inside', null],
    ['one', 'one', 'before', null],
    ['one', 'two', 'inside', null],
    ['one', 'sceneA', 'before', null],
    ['sceneA', 'two', 'before', { parentId: null, index: 1 }],
    ['two', 'group', 'inside', null],
    ['two', 'one', 'after', null],
    ['missing', 'one', 'before', null]
  ])('puts %s %s of %s', (dragged, target, zone, expected) => {
    expect(dropPlace(items, dragged, target, zone)).toEqual(expected)
  })
})

describe('stepPlace', () => {
  it('moves one step among siblings and stops at the ends', () => {
    expect(stepPlace(items, 'two', -1)).toEqual({ parentId: null, index: 0 })
    expect(stepPlace(items, 'sceneA', 1)).toEqual({ parentId: 'group', index: 1 })
    expect(stepPlace(items, 'one', -1)).toBeNull()
    expect(stepPlace(items, 'three', 1)).toBeNull()
  })
})

describe('previewing a move', () => {
  const list = [
    item('a', 'scene', null, 0),
    item('g', 'scenegroup', null, 1),
    item('b', 'scene', 'g', 0),
    item('c', 'scene', null, 2)
  ]
  const titles = (items: typeof list, parentId: string | null) =>
    childrenOf(items, parentId).map((entry) => entry.id)

  it('places the item without changing the original list', () => {
    const moved = movedItems(list, 'c', { parentId: 'g', index: 0 })
    expect(titles(moved, null)).toEqual(['a', 'g'])
    expect(titles(moved, 'g')).toEqual(['c', 'b'])
    expect(titles(list, null)).toEqual(['a', 'g', 'c'])
  })

  it('moves a label among the cards and ignores an unknown id', () => {
    expect(titles(movedItems(list, 'g', { parentId: null, index: 0 }), null)).toEqual(['g', 'a', 'c'])
    expect(movedItems(list, 'x', { parentId: null, index: 0 })).toEqual(list)
  })
})
