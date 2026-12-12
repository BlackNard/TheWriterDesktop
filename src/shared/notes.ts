import type { BibleType, DocNode } from './types'

export const NOTE_LIMITS = {
  folders: 50,
  notes: 500,
  folderDepth: 1,
  general: 5000,
  generalFolders: 500,
  generalDepth: 8
} as const

const TAG = /(^|[\s([{"'«])#([\p{L}\p{N}_][\p{L}\p{N}_-]{0,48})/gu

export function hashTags(text: string): string[] {
  const found = new Map<string, string>()
  for (const match of text.matchAll(TAG)) {
    const tag = match[2].replace(/[-_]+$/u, '')
    if (tag !== '' && !found.has(tag.toLowerCase())) found.set(tag.toLowerCase(), tag)
  }
  return [...found.values()]
}

export function mentionIds(doc: DocNode | null): string[] {
  const ids = new Set<string>()
  function walk(node: DocNode): void {
    if (node.type === 'wikiLink' && typeof node.attrs?.id === 'string') ids.add(node.attrs.id)
    for (const child of node.content ?? []) walk(child)
  }
  if (doc) walk(doc)
  return [...ids]
}

export function relabelDoc(doc: DocNode, id: string, label: string): { doc: DocNode; changed: boolean } {
  let changed = false
  function walk(node: DocNode): DocNode {
    let next = node
    if (node.type === 'wikiLink' && node.attrs?.id === id && node.attrs.label !== label) {
      changed = true
      next = { ...node, attrs: { ...node.attrs, label } }
    }
    if (node.content) {
      const content = node.content.map(walk)
      if (content.some((child, index) => child !== node.content![index])) next = { ...next, content }
    }
    return next
  }
  const result = walk(doc)
  return { doc: result, changed }
}

export interface NoteTemplate {
  key: string
  sections: readonly string[]
}

export const NOTE_TEMPLATES: Record<BibleType, readonly NoteTemplate[]> = {
  character: [
    { key: 'backstory', sections: ['early', 'turning', 'now'] },
    { key: 'voice', sections: ['speech', 'habits', 'sample'] },
    { key: 'relationships', sections: ['family', 'allies', 'rivals'] },
    { key: 'arc', sections: ['start', 'middle', 'end'] },
    { key: 'scenes', sections: ['appears', 'wants', 'changes'] }
  ],
  location: [
    { key: 'senses', sections: ['sights', 'sounds', 'smells'] },
    { key: 'history', sections: ['founding', 'events', 'secrets'] },
    { key: 'layout', sections: ['entrances', 'rooms', 'nearby'] },
    { key: 'life', sections: ['people', 'customs', 'trade'] }
  ],
  term: [
    { key: 'usage', sections: ['meaning', 'example', 'related'] },
    { key: 'lore', sections: ['origin', 'rules', 'exceptions'] }
  ]
}

export function templateBody(template: NoteTemplate, heading: (section: string) => string): DocNode {
  return {
    type: 'doc',
    content: template.sections.flatMap((section) => [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: heading(section) }] },
      { type: 'paragraph' }
    ])
  }
}
