import { describe, expect, it } from 'vitest'
import { branchIds, childrenOf, dropPlace, possibleParents, stepPlace, wordsWithin } from './outline'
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
    direction: 'ltr',
    wordCount,
    createdAt: '',
    updatedAt: ''
  }
}

const items = [
  item('part', 'part', null, 0),
  item('one', 'chapter', 'part', 0, 10),
  item('sceneA', 'scene', 'one', 0, 1),
  item('sceneB', 'scene', 'one', 1, 2),
  item('two', 'chapter', 'part', 1, 20),
  item('loose', 'chapter', null, 1, 100),
  item('last', 'chapter', null, 2)
]

const ids = (list: ManuscriptItem[]) => list.map((entry) => entry.id)

describe('reading the tree', () => {
  it('finds children in order', () => {
    expect(ids(childrenOf([...items].reverse(), null))).toEqual(['part', 'loose', 'last'])
    expect(ids(childrenOf(items, 'one'))).toEqual(['sceneA', 'sceneB'])
  })

  it('lists a branch and adds up its words', () => {
    expect(branchIds(items, 'part')).toEqual(['part', 'one', 'sceneA', 'sceneB', 'two'])
    expect(wordsWithin(items, 'part')).toBe(33)
    expect(wordsWithin(items, 'one')).toBe(13)
    expect(wordsWithin(items, null)).toBe(133)
  })
})

describe('dropPlace', () => {
  it.each<[string, string, 'before' | 'inside' | 'after', { parentId: string | null; index: number } | null]>([
    ['two', 'one', 'before', { parentId: 'part', index: 0 }],
    ['one', 'two', 'after', { parentId: 'part', index: 1 }],
    ['last', 'loose', 'before', { parentId: null, index: 1 }],
    ['loose', 'one', 'after', { parentId: 'part', index: 1 }],
    ['loose', 'part', 'inside', { parentId: 'part', index: 2 }],
    ['sceneA', 'two', 'inside', { parentId: 'two', index: 0 }],
    ['one', 'part', 'before', { parentId: null, index: 0 }],
    ['one', 'one', 'before', null],
    ['part', 'one', 'before', null],
    ['part', 'loose', 'inside', null],
    ['sceneA', 'part', 'inside', null],
    ['sceneA', 'loose', 'before', null],
    ['one', 'two', 'before', null],
    ['two', 'one', 'after', null],
    ['two', 'part', 'inside', null],
    ['missing', 'one', 'before', null]
  ])('puts %s %s of %s', (dragged, target, zone, expected) => {
    expect(dropPlace(items, dragged, target, zone)).toEqual(expected)
  })
})

describe('stepPlace', () => {
  it('moves one step among siblings and stops at the ends', () => {
    expect(stepPlace(items, 'two', -1)).toEqual({ parentId: 'part', index: 0 })
    expect(stepPlace(items, 'one', 1)).toEqual({ parentId: 'part', index: 1 })
    expect(stepPlace(items, 'one', -1)).toBeNull()
    expect(stepPlace(items, 'last', 1)).toBeNull()
  })
})

describe('possibleParents', () => {
  it('offers only places that may hold the item', () => {
    expect(possibleParents(items, 'loose')).toEqual([null, 'part'])
    expect(possibleParents(items, 'sceneA')).toEqual(['one', 'two', 'loose', 'last'])
    expect(possibleParents(items, 'part')).toEqual([null])
  })
})
