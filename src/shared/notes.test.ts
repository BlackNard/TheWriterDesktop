import { describe, expect, it } from 'vitest'
import { hashTags, mentionIds, NOTE_TEMPLATES, relabelDoc, templateBody } from './notes'
import type { DocNode } from './types'

const link = (id: string, label: string): DocNode => ({ type: 'wikiLink', attrs: { id, label } })
const doc = (...content: DocNode[]): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }]
})
const text = (value: string): DocNode => ({ type: 'text', text: value })

describe('hashTags', () => {
  it('finds tags at word starts in any script, once each', () => {
    expect(hashTags('A #Storm and #storm, then (#sea) and #بحر-عميق.')).toEqual(['Storm', 'sea', 'بحر-عميق'])
  })

  it('ignores a hash inside a word, a bare hash and a trailing dash', () => {
    expect(hashTags('C# is a#b # alone #end-')).toEqual(['end'])
    expect(hashTags('')).toEqual([])
  })

  it('stops a tag at fifty characters', () => {
    expect(hashTags(`#${'a'.repeat(80)}`)[0]).toHaveLength(49)
  })
})

describe('mentionIds', () => {
  it('lists every linked item once, in order, at any depth', () => {
    const nested: DocNode = {
      type: 'doc',
      content: [
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [link('b', 'B')] }] }] },
        { type: 'paragraph', content: [link('a', 'A'), link('b', 'B')] }
      ]
    }
    expect(mentionIds(nested)).toEqual(['b', 'a'])
    expect(mentionIds(null)).toEqual([])
  })
})

describe('relabelDoc', () => {
  it('changes the label of one item everywhere and nothing else', () => {
    const before = doc(text('x'), link('a', 'Old'), link('b', 'Other'), link('a', 'Old'))
    const { doc: after, changed } = relabelDoc(before, 'a', 'New')
    expect(changed).toBe(true)
    expect(mentionIds(after)).toEqual(['a', 'b'])
    expect(JSON.stringify(after)).toContain('"label":"New"')
    expect(JSON.stringify(after)).toContain('"label":"Other"')
    expect(JSON.stringify(before)).not.toContain('New')
  })

  it('reports no change when the label is already right or the item is absent', () => {
    const before = doc(link('a', 'Same'))
    expect(relabelDoc(before, 'a', 'Same').changed).toBe(false)
    expect(relabelDoc(before, 'z', 'x').changed).toBe(false)
    expect(relabelDoc(before, 'z', 'x').doc).toBe(before)
  })
})

describe('templates', () => {
  it('offers templates for every kind, with unique keys', () => {
    expect(NOTE_TEMPLATES.character).toHaveLength(5)
    expect(NOTE_TEMPLATES.location).toHaveLength(4)
    for (const list of Object.values(NOTE_TEMPLATES)) {
      expect(new Set(list.map((template) => template.key)).size).toBe(list.length)
    }
  })

  it('builds a document with a heading and an empty paragraph per section', () => {
    const body = templateBody(NOTE_TEMPLATES.term[0], (section) => section.toUpperCase())
    expect(body.content).toHaveLength(6)
    expect(body.content?.[0]).toEqual({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'MEANING' }]
    })
  })
})
