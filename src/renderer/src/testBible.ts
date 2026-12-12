import { WriterError, type WriterApi } from '@shared/ipc'
import { canContainEntry } from '@shared/bible'
import { hashTags, mentionIds, relabelDoc } from '@shared/notes'
import type {
  Appearance,
  BibleEntry,
  BibleType,
  DocNode,
  ItemLink,
  LinkTarget,
  NoteDocument,
  NoteEntry,
  ProfileImage
} from '@shared/types'
import { vi } from 'vitest'

type Api = WriterApi['bible']

export function fakeBible() {
  let entries: BibleEntry[] = []
  let created = 0
  const state = {
    appearances: new Map<string, Appearance[]>(),
    relations: [] as ItemLink[],
    mentions: [] as ItemLink[]
  }

  const require = (id: string): BibleEntry => {
    const found = entries.find((entry) => entry.id === id)
    if (!found) throw new WriterError('not_found', `Unknown profile: ${id}`)
    return found
  }
  const forProject = (projectId: string) =>
    entries.filter((entry) => entry.projectId === projectId).map((entry) => ({ ...entry }))
  const siblings = (projectId: string, parentId: string | null) =>
    entries.filter((entry) => entry.projectId === projectId && entry.parentId === parentId)

  const create = vi.fn<Api['create']>(async (projectId, input) => {
    const title = input.title.trim()
    if (title === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
    const parent = input.parentId === null ? null : require(input.parentId)
    if (!canContainEntry((parent?.typeKey as BibleType | undefined) ?? null, input.typeKey)) {
      throw new WriterError('validation', 'This profile cannot go inside that one')
    }
    created += 1
    const id = `bible-${created}`
    entries.push({
      id,
      projectId,
      typeKey: input.typeKey,
      parentId: input.parentId,
      position: siblings(projectId, input.parentId).length,
      title,
      tags: [],
      updatedAt: '2026-12-06T10:00:00.000Z'
    })
    return { id, entries: forProject(projectId) }
  })

  const rename = vi.fn<Api['rename']>(async (id, title) => {
    const name = title.trim()
    if (name === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
    const entry = require(id)
    entry.title = name
    return { ...entry }
  })

  const move = vi.fn<Api['move']>(async (id, parentId) => {
    const entry = require(id)
    entry.parentId = parentId
    return forProject(entry.projectId)
  })

  const remove = vi.fn<Api['delete']>(async (id) => {
    const entry = require(id)
    for (const region of entries.filter((other) => other.parentId === id)) region.parentId = null
    entries = entries.filter((other) => other.id !== id)
    return forProject(entry.projectId)
  })

  const search = vi.fn<Api['search']>(async (projectId, query) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return forProject(projectId)
      .filter((entry) =>
        words.every((word) =>
          [entry.title, ...entry.tags].some((text) =>
            text.toLowerCase().split(/\s+/).some((part) => part.startsWith(word))
          )
        )
      )
      .map((entry) => entry.id)
  })

  const stored = new Map<string, { fields: Record<string, string>; answers: Record<string, string>; direction: 'ltr' | 'rtl' }>()
  const profileOf = (id: string) => {
    const entry = require(id)
    const kept = stored.get(id) ?? { fields: {}, answers: {}, direction: 'ltr' as const }
    return { ...entry, ...structuredClone(kept) }
  }
  const get = vi.fn<Api['get']>(async (id) => profileOf(id))
  const update = vi.fn<Api['update']>(async (id, patch) => {
    const now = profileOf(id)
    const next = {
      fields: patch.fields ?? now.fields,
      answers: patch.answers ?? now.answers,
      direction: patch.direction ?? now.direction
    }
    stored.set(id, structuredClone(next))
    return profileOf(id)
  })

  return {
    get,
    update,
    list: vi.fn<Api['list']>(async (projectId) => forProject(projectId)),
    create,
    rename,
    move,
    delete: remove,
    search,
    appearances: vi.fn<Api['appearances']>(async (id) => {
      require(id)
      return state.appearances.get(id) ?? []
    }),
    graph: vi.fn<Api['graph']>(async (projectId) => {
      const ids = new Set(forProject(projectId).map((entry) => entry.id))
      return {
        relations: state.relations.filter((link) => ids.has(link.sourceId) && ids.has(link.targetId)),
        mentions: state.mentions.filter((link) => ids.has(link.sourceId) && ids.has(link.targetId))
      }
    }),
    state: {
      appearances: state.appearances,
      relations: state.relations,
      mentions: state.mentions,
      entries: () => entries,
      seed(entry: Partial<BibleEntry> & Pick<BibleEntry, 'id' | 'projectId' | 'title'>) {
        entries.push({
          typeKey: 'character',
          parentId: null,
          position: siblings(entry.projectId, entry.parentId ?? null).length,
          tags: [],
          updatedAt: '2026-12-06T10:00:00.000Z',
          ...entry
        })
      }
    }
  }
}

type ImagesApi = WriterApi['images']

export function fakeImages() {
  const pictures = new Map<string, ProfileImage[]>()
  let made = 0
  const of = (itemId: string) => pictures.get(itemId) ?? []
  const renumber = (itemId: string) => of(itemId).forEach((picture, position) => (picture.position = position))
  const find = (id: string) => {
    for (const list of pictures.values()) {
      const found = list.find((picture) => picture.id === id)
      if (found) return found
    }
    throw new WriterError('not_found', `Unknown picture: ${id}`)
  }
  return {
    list: vi.fn<ImagesApi['list']>(async (itemId) => of(itemId).map((picture) => ({ ...picture }))),
    add: vi.fn<ImagesApi['add']>(async (itemId, _bytes, caption) => {
      if (of(itemId).length >= 20) throw new WriterError('validation', 'too many')
      made += 1
      const list = of(itemId)
      list.push({ id: `picture-${made}`, itemId, caption, url: 'data:image/png;base64,AAAA', position: list.length })
      pictures.set(itemId, list)
      return list.map((picture) => ({ ...picture }))
    }),
    caption: vi.fn<ImagesApi['caption']>(async (id, caption) => {
      const picture = find(id)
      picture.caption = caption
      return { ...picture }
    }),
    remove: vi.fn<ImagesApi['remove']>(async (id) => {
      const picture = find(id)
      pictures.set(picture.itemId, of(picture.itemId).filter((other) => other.id !== id))
      renumber(picture.itemId)
      return of(picture.itemId).map((other) => ({ ...other }))
    })
  }
}

type NotesApi = WriterApi['notes']

interface StoredNote extends NoteDocument {
  projectId: string
}

export function fakeNotes(bible: ReturnType<typeof fakeBible>) {
  const stored: StoredNote[] = []
  let made = 0
  const find = (id: string) => {
    const found = stored.find((note) => note.id === id)
    if (!found) throw new WriterError('not_found', `Unknown note: ${id}`)
    return found
  }
  const owner = (id: string) => bible.state.entries().find((entry) => entry.id === id)
  const filings = new Map<string, string[]>()
  const filedUnder = (note: StoredNote) => [
    ...(note.ownerId ? [note.ownerId] : []),
    ...(filings.get(note.id) ?? [])
  ]
  const entryOf = ({ body: _body, projectId: _project, ...entry }: StoredNote): NoteEntry => ({
    ...entry,
    filedUnder: filedUnder({ ...entry, body: null, projectId: '' })
  })
  const listOf = (ownerId: string): NoteEntry[] =>
    stored.filter((note) => filedUnder(note).includes(ownerId)).map(entryOf)
  const generalOf = (projectId: string): NoteEntry[] =>
    stored
      .filter(
        (note) => note.projectId === projectId && (note.typeKey === 'note' || note.ownerId === '')
      )
      .map((note) => (note.ownerId ? { ...entryOf(note), folderId: null } : entryOf(note)))
  const refile = (note: StoredNote, home: string) => {
    if (note.ownerId) filings.set(note.id, [...(filings.get(note.id) ?? []), note.ownerId])
    note.ownerId = home
  }
  const textOf = (note: DocNode | null): string => {
    if (!note) return ''
    if (note.type === 'text') return note.text ?? ''
    return (note.content ?? []).map(textOf).join(' ')
  }
  const relabel = (id: string, title: string) => {
    for (const note of stored) {
      if (note.body) note.body = relabelDoc(note.body, id, title).doc
    }
  }

  const rename = (id: string, title: string) => {
    const name = title.trim()
    if (name === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
    const note = find(id)
    note.title = name
    relabel(id, name)
    return note
  }

  const api = {
    list: vi.fn<NotesApi['list']>(async (ownerId) => listOf(ownerId)),
    create: vi.fn<NotesApi['create']>(async (ownerId, input) => {
      const profile = owner(ownerId)
      if (!profile) throw new WriterError('not_found', `Unknown profile: ${ownerId}`)
      const title = input.title.trim()
      if (title === '') throw new WriterError('validation', 'Title must be 1 to 200 characters')
      made += 1
      const body = input.body ?? null
      stored.push({
        id: `note-${made}`,
        projectId: profile.projectId,
        ownerId,
        folderId: input.folderId,
        typeKey: input.typeKey,
        position: stored.filter((note) => note.ownerId === ownerId).length,
        title,
        wordCount: 0,
        tags: hashTags(textOf(body)),
        updatedAt: '2026-12-06T10:00:00.000Z',
        filedUnder: [],
        body
      })
      return { id: `note-${made}`, notes: listOf(ownerId) }
    }),
    get: vi.fn<NotesApi['get']>(async (id) => {
      const note = find(id)
      return structuredClone({ ...entryOf(note), body: note.body })
    }),
    rename: vi.fn<NotesApi['rename']>(async (id, title) => {
      return entryOf(rename(id, title))
    }),
    move: vi.fn<NotesApi['move']>(async (id, folderId) => {
      const note = find(id)
      note.folderId = folderId
      return listOf(note.ownerId)
    }),
    transfer: vi.fn<NotesApi['transfer']>(async (id, ownerId) => {
      const note = find(id)
      const from = note.ownerId
      note.ownerId = ownerId
      note.folderId = null
      return listOf(from)
    }),
    delete: vi.fn<NotesApi['delete']>(async (id) => {
      const note = find(id)
      const gone = new Set([id])
      for (const child of stored.filter((other) => other.folderId === id)) {
        if (note.ownerId) gone.add(child.id)
        else child.folderId = note.folderId
      }
      for (let at = stored.length - 1; at >= 0; at -= 1) if (gone.has(stored[at].id)) stored.splice(at, 1)
      return note.ownerId ? listOf(note.ownerId) : generalOf(note.projectId)
    }),
    saveBody: vi.fn<NotesApi['saveBody']>(async (id, body) => {
      const note = find(id)
      note.body = structuredClone(body)
      note.tags = hashTags(textOf(body))
      return { wordCount: textOf(body).split(/\s+/).filter(Boolean).length, updatedAt: '2026-12-06T10:05:00.000Z' }
    }),
    general: vi.fn<NotesApi['general']>(async (projectId) => generalOf(projectId)),
    createGeneral: vi.fn<NotesApi['createGeneral']>(async (projectId, input) => {
      made += 1
      const body = input.body ?? null
      stored.push({
        id: `note-${made}`,
        projectId,
        ownerId: '',
        folderId: input.folderId,
        typeKey: input.typeKey,
        position: stored.length,
        title: input.title.trim(),
        wordCount: 0,
        tags: hashTags(textOf(body)),
        updatedAt: '2026-12-06T10:00:00.000Z',
        filedUnder: [],
        body
      })
      return { id: `note-${made}`, notes: generalOf(projectId) }
    }),
    file: vi.fn<NotesApi['file']>(async (id, profileId) => {
      const note = find(id)
      if (!filedUnder(note).includes(profileId)) {
        filings.set(id, [...(filings.get(id) ?? []), profileId])
      }
      return generalOf(note.projectId)
    }),
    unfile: vi.fn<NotesApi['unfile']>(async (id, profileId) => {
      const note = find(id)
      if (note.ownerId === profileId) {
        note.ownerId = ''
        note.folderId = null
      }
      filings.set(id, (filings.get(id) ?? []).filter((other) => other !== profileId))
      return generalOf(note.projectId)
    }),
    place: vi.fn<NotesApi['place']>(async (id, folderId) => {
      const note = find(id)
      if (folderId && note.ownerId) refile(note, '')
      if (!note.ownerId) note.folderId = folderId
      return generalOf(note.projectId)
    }),
    search: vi.fn<NotesApi['search']>(async (projectId, query) =>
      stored
        .filter(
          (note) =>
            note.projectId === projectId &&
            `${note.title} ${textOf(note.body)}`.toLowerCase().includes(query.trim().toLowerCase())
        )
        .map((note) => note.id)
    ),
    graph: vi.fn<NotesApi['graph']>(async (projectId) => {
      const notes = stored.filter((note) => note.projectId === projectId && note.typeKey === 'note')
      const edges = notes.flatMap((note) => [
        ...filedUnder(note).map((target) => ({ source: note.id, target, filed: true })),
        ...(note.body ? mentionIds(note.body) : []).map((target) => ({
          source: note.id,
          target,
          filed: false
        }))
      ])
      return {
        nodes: [
          ...notes.map((note) => ({ id: note.id, title: note.title, kind: 'note' as const })),
          ...bible.state
            .entries()
            .filter((entry) => edges.some((edge) => edge.target === entry.id))
            .map((entry) => ({ id: entry.id, title: entry.title, kind: entry.typeKey }))
        ],
        edges
      }
    }),
    linkables: vi.fn<NotesApi['linkables']>(async (projectId) => {
      const profiles: LinkTarget[] = bible.state
        .entries()
        .filter((entry) => entry.projectId === projectId)
        .map((entry) => ({
          id: entry.id,
          title: entry.title,
          typeKey: entry.typeKey,
          ownerId: entry.id,
          ownerTitle: entry.title
        }))
      const notes: LinkTarget[] = stored
        .filter((note) => note.projectId === projectId && note.typeKey === 'note')
        .map((note) => ({
          id: note.id,
          title: note.title,
          typeKey: 'note' as const,
          ownerId: note.ownerId,
          ownerTitle: owner(note.ownerId)?.title ?? ''
        }))
      return [...profiles, ...notes]
    }),
    backlinks: vi.fn<NotesApi['backlinks']>(async (itemId) =>
      stored
        .filter((note) => note.body && mentionIds(note.body).includes(itemId))
        .map((note) => ({
          noteId: note.id,
          noteTitle: note.title,
          ownerId: note.ownerId,
          ownerTitle: owner(note.ownerId)?.title ?? ''
        }))
    )
  }
  return api
}

type ConnectionsApi = WriterApi['connections']

export function fakeConnections(bible: ReturnType<typeof fakeBible>) {
  const tags = new Map<string, string[]>()
  const touching = (itemId: string) =>
    [...bible.state.relations, ...bible.state.mentions]
      .filter((link) => link.sourceId === itemId || link.targetId === itemId)
      .map((link) => ({ ...link }))
  return {
    tags: vi.fn<ConnectionsApi['tags']>(async (itemId) => [...(tags.get(itemId) ?? [])]),
    setTags: vi.fn<ConnectionsApi['setTags']>(async (itemId, next) => {
      const clean = [...new Set(next.map((tag) => tag.trim()).filter(Boolean))]
      tags.set(itemId, clean)
      const entry = bible.state.entries().find((candidate) => candidate.id === itemId)
      if (entry) entry.tags = clean
      return [...clean]
    }),
    links: vi.fn<ConnectionsApi['links']>(async (itemId) => touching(itemId)),
    link: vi.fn<ConnectionsApi['link']>(async (sourceId, targetId, label) => {
      const clean = label.trim()
      if (clean === '') throw new WriterError('validation', 'A label is needed')
      if (sourceId === targetId) throw new WriterError('validation', 'An item cannot link to itself')
      const exists = bible.state.relations.some(
        (link) => link.sourceId === sourceId && link.targetId === targetId && link.label === clean
      )
      if (!exists) bible.state.relations.push({ sourceId, targetId, kind: 'relation', label: clean })
      return touching(sourceId)
    }),
    unlink: vi.fn<ConnectionsApi['unlink']>(async (sourceId, targetId, label) => {
      const at = bible.state.relations.findIndex(
        (link) => link.sourceId === sourceId && link.targetId === targetId && link.label === label.trim()
      )
      if (at >= 0) bible.state.relations.splice(at, 1)
      return touching(sourceId)
    })
  }
}
