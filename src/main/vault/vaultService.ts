import { randomUUID } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { serializeDoc } from '@shared/doc'
import { IDEA_LIMIT } from '@shared/ideas'
import { plainText } from '@shared/text'
import {
  VAULT_KINDS,
  VAULT_LIMITS,
  type VaultKind,
  type VaultResult,
  type VaultScan
} from '@shared/vault'
import { isRecord, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import type { BibleService } from '../services/bibleService'
import type { IdeasService } from '../services/ideasService'
import type { ManuscriptService } from '../services/manuscriptService'
import type { NotesService } from '../services/notesService'
import { parseNote, resolveLinks, type ParsedNote } from './markdown'

const PROFILE_KINDS = ['character', 'location', 'term'] as const
type ProfileKind = (typeof PROFILE_KINDS)[number]

const HINTS: [VaultKind, RegExp][] = [
  ['character', /character|people|person|cast|شخصي/i],
  ['location', /location|place|setting|أماكن|مكان|الأماكن/i],
  ['term', /term|glossary|lore|world|مصطلح|معجم/i],
  ['chapter', /chapter|manuscript|draft|فصل|فصول/i],
  ['idea', /idea|inbox|فكرة|أفكار/i]
]

interface Held extends ParsedNote {
  key: string
  title: string
}

interface Choice {
  note: Held
  kind: VaultKind
  owner: { entryId: string } | { key: string } | null
}

const fold = (value: string) => value.trim().toLocaleLowerCase()

function suggest(folder: string, note: ParsedNote): VaultKind {
  for (const source of [note.type, folder, note.tags.join(' ')]) {
    const hit = source && HINTS.find(([, pattern]) => pattern.test(source))
    if (hit) return hit[0]
  }
  return plainText(note.body).length > IDEA_LIMIT / 2 ? 'term' : 'idea'
}

async function markdownFiles(root: string): Promise<{ files: string[]; skipped: number }> {
  const files: string[] = []
  let skipped = 0
  const queue = ['']
  while (queue.length) {
    const folder = queue.shift()!
    const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.isDirectory()) queue.push(path)
      else if (extname(entry.name).toLowerCase() === '.md') {
        if (files.length < VAULT_LIMITS.files) files.push(path)
        else skipped += 1
      }
    }
  }
  return { files, skipped }
}

export class VaultService {
  private held = new Map<string, Held>()

  constructor(
    private readonly db: Db,
    private readonly services: {
      bible: BibleService
      notes: NotesService
      ideas: IdeasService
      manuscript: ManuscriptService
    },
    private readonly choose: () => Promise<string | null>
  ) {}

  async scan(): Promise<VaultScan | null> {
    const root = await this.choose()
    if (!root) return null
    const { files, skipped: over } = await markdownFiles(root)
    let skipped = over
    const held = new Map<string, Held>()
    const notes: VaultScan['notes'] = []
    for (const key of files.sort((a, b) => a.localeCompare(b))) {
      const path = join(root, key)
      const size = await stat(path).then(
        (found) => found.size,
        () => Infinity
      )
      if (size > VAULT_LIMITS.fileBytes) {
        skipped += 1
        continue
      }
      let parsed: ParsedNote
      try {
        parsed = parseNote(await readFile(path, 'utf8'))
        serializeDoc(parsed.body)
      } catch {
        skipped += 1
        continue
      }
      const name = basename(key, extname(key))
      const title = [...name].slice(0, 200).join('').trim() || 'Note'
      const folder = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : ''
      const text = plainText(parsed.body)
      held.set(key, { ...parsed, key, title })
      notes.push({
        key,
        folder,
        title,
        preview: text.slice(0, VAULT_LIMITS.preview),
        length: title.length + 1 + text.length,
        suggestion: suggest(folder, parsed)
      })
    }
    this.held = held
    return { name: basename(root), notes, skipped }
  }

  apply(projectId: string, raw: unknown): VaultResult {
    const choices = this.read(raw)
    return this.db.transaction(() => this.write(projectId, choices))
  }

  private read(raw: unknown): Choice[] {
    if (!Array.isArray(raw) || raw.length > VAULT_LIMITS.files) {
      throw new ValidationError('Choices must be a list')
    }
    const seen = new Set<string>()
    return raw.map((entry) => {
      if (!isRecord(entry) || !VAULT_KINDS.includes(entry.kind as VaultKind)) {
        throw new ValidationError('Unknown choice')
      }
      const note = this.held.get(entry.key as string)
      if (!note || seen.has(note.key)) throw new ValidationError('Read the vault again')
      seen.add(note.key)
      const { owner } = entry
      let found: Choice['owner'] = null
      if (entry.kind === 'note') {
        if (isRecord(owner) && typeof owner.entryId === 'string') {
          found = { entryId: owner.entryId }
        } else if (isRecord(owner) && typeof owner.key === 'string') {
          found = { key: owner.key }
        } else {
          throw new ValidationError('A note needs a profile')
        }
      }
      return { note, kind: entry.kind as VaultKind, owner: found }
    })
  }

  private write(projectId: string, choices: Choice[]): VaultResult {
    const { bible, notes, ideas, manuscript } = this.services
    const result: VaultResult = { profiles: 0, notes: 0, ideas: 0, chapters: 0 }
    const existing = bible.list(projectId)
    const ids = new Set(existing.map((entry) => entry.id))
    const links = new Map(existing.map((entry) => [fold(entry.title), entry.id]))
    const profiles = new Map<string, string>()
    const writer = notes.bulk(projectId)
    const byName = new Map(
      existing.map((entry) => [`${entry.typeKey}:${fold(entry.title)}`, entry.id])
    )
    const bodies: { note: Held; save(doc: Held['body']): void; linked: boolean }[] = []

    const addNote = (ownerId: string, note: Held) => {
      const id = writer.add(ownerId, note.title)
      result.notes += 1
      if (!links.has(fold(note.title))) links.set(fold(note.title), id)
      bodies.push({ note, linked: true, save: (doc) => writer.fill(id, doc) })
    }

    for (const { note, kind } of choices) {
      if (!PROFILE_KINDS.includes(kind as ProfileKind)) continue
      const name = `${kind}:${fold(note.title)}`
      let id = byName.get(name)
      if (!id) {
        id = bible.create(projectId, { typeKey: kind, title: note.title, parentId: null }).id
        byName.set(name, id)
        result.profiles += 1
      }
      profiles.set(note.key, id)
      links.set(fold(note.title), id)
      if (plainText(note.body)) addNote(id, note)
    }

    const created = new Set(profiles.values())
    for (const { note, kind, owner } of choices) {
      if (kind === 'note') {
        const id = 'entryId' in owner! ? owner.entryId : profiles.get(owner!.key)
        if (!id || !(ids.has(id) || created.has(id))) {
          throw new ValidationError('A note needs a profile of this novel')
        }
        addNote(id, note)
      } else if (kind === 'idea') {
        const body = plainText(resolveLinks(note.body, () => null))
        const text = body ? `${note.title}\n${body}` : note.title
        if (text.length > IDEA_LIMIT) throw new ValidationError('The note is too long for an idea')
        ideas.keep(randomUUID(), projectId, text)
        result.ideas += 1
      } else if (kind === 'chapter') {
        const { id } = manuscript.create(projectId, {
          typeKey: 'chapter',
          parentId: null,
          title: note.title
        })
        result.chapters += 1
        bodies.push({ note, linked: false, save: (doc) => manuscript.replaceBody(id, doc) })
      }
    }

    for (const { note, save, linked } of bodies) {
      save(resolveLinks(note.body, (target) => (linked ? this.linkTo(links, target) : null)))
    }
    return result
  }

  private linkTo(links: Map<string, string>, target: string): string | null {
    return links.get(fold(target.slice(target.lastIndexOf('/') + 1))) ?? null
  }
}
