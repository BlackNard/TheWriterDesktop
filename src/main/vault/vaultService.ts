import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { serializeDoc } from '@shared/doc'
import { NOTE_LIMITS } from '@shared/notes'
import { plainText } from '@shared/text'
import type { DocNode, NoteEntry } from '@shared/types'
import { VAULT_LIMITS, type VaultResult, type VaultScan } from '@shared/vault'
import { ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { NoteSourcesRepo, type NoteSource } from '../repos/noteSourcesRepo'
import type { BibleService } from '../services/bibleService'
import type { NotesService } from '../services/notesService'
import { parseNote, resolveLinks, type ParsedNote } from './markdown'

interface Placed {
  file: Held
  id: string
}

interface Held extends ParsedNote {
  key: string
  title: string
  folder: string
  hash: string
}

const fold = (value: string) => value.trim().toLocaleLowerCase()
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const words = (doc: DocNode | null) => plainText(doc).replace(/\s+/g, ' ').trim()

function shape(node: DocNode): unknown {
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([name, value]) => value != null && !(node.type === 'wikiLink' && name === 'label'))
    .sort(([first], [second]) => first.localeCompare(second))
  const marks = (node.marks ?? []).map((mark) => [mark.type, mark.attrs ?? null])
  return [node.type, node.text ?? '', attrs, marks, (node.content ?? []).map(shape)]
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

const spelled = (value: string) =>
  value.normalize('NFC').trim().toLocaleLowerCase().replace(/\.md$/, '')
const pathOf = (file: Held) => spelled(file.key)
const nameOf = (file: Held) => pathOf(file).slice(pathOf(file).lastIndexOf('/') + 1)

function linkFinder(placed: Placed[], titles: Map<string, string>) {
  const byName = new Map<string, Placed[]>()
  const byAlias = new Map<string, string>()
  for (const entry of placed) {
    const name = nameOf(entry.file)
    byName.set(name, [...(byName.get(name) ?? []), entry])
    for (const alias of entry.file.aliases) byAlias.set(spelled(alias), entry.id)
  }
  return (source: Held, target: string): string | null => {
    const wanted = spelled(target).replace(/^(\.?\/)+/, '')
    const last = wanted.slice(wanted.lastIndexOf('/') + 1)
    const near = (entry: Placed) => Number(entry.file.folder !== source.folder)
    const [found] = (byName.get(last) ?? [])
      .filter((entry) => `/${pathOf(entry.file)}`.endsWith(`/${wanted}`))
      .sort(
        (first, second) =>
          near(first) - near(second) ||
          pathOf(first.file).length - pathOf(second.file).length ||
          pathOf(first.file).localeCompare(pathOf(second.file))
      )
    return found?.id ?? byAlias.get(wanted) ?? titles.get(last) ?? null
  }
}

function withNewLinks(
  parsed: DocNode,
  held: DocNode,
  find: (target: string) => string | null
): DocNode {
  if (parsed.type === 'wikiLink') {
    const id = held.type === 'text' ? find(String(parsed.attrs?.target ?? '')) : null
    return id ? { type: 'wikiLink', attrs: { id, label: String(parsed.attrs?.label ?? '') } } : held
  }
  const content = parsed.content
  if (!held.content || held.content.length !== content?.length) return held
  return {
    ...held,
    content: held.content.map((child, index) => withNewLinks(content[index], child, find))
  }
}

export class VaultService {
  private held: { name: string; notes: Held[] } | null = null
  private readonly sources: NoteSourcesRepo

  constructor(
    private readonly db: Db,
    private readonly services: { bible: BibleService; notes: NotesService },
    private readonly choose: () => Promise<string | null>
  ) {
    this.sources = new NoteSourcesRepo(db)
  }

  async scan(): Promise<VaultScan | null> {
    const root = await this.choose()
    if (!root) return null
    const { files, skipped: over } = await markdownFiles(root)
    let skipped = over
    const held: Held[] = []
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
      let source: string
      let parsed: ParsedNote
      try {
        source = await readFile(path, 'utf8')
        parsed = parseNote(source)
        serializeDoc(parsed.body)
      } catch {
        skipped += 1
        continue
      }
      const name = basename(key, extname(key))
      const title = [...name].slice(0, 200).join('').trim() || 'Note'
      const folder = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : ''
      held.push({ ...parsed, key, title, folder, hash: digest(source) })
    }
    this.held = { name: basename(root), notes: held }
    return {
      name: basename(root),
      notes: held.map((note) => ({
        key: note.key,
        folder: note.folder,
        title: note.title,
        preview: plainText(note.body).slice(0, VAULT_LIMITS.preview)
      })),
      skipped
    }
  }

  apply(projectId: string): VaultResult {
    const held = this.held
    if (!held) throw new ValidationError('Read the vault again')
    return this.db.transaction(() => this.write(projectId, held.name, held.notes))
  }

  private write(projectId: string, vault: string, files: Held[]): VaultResult {
    const { bible, notes } = this.services
    const result: VaultResult = { added: 0, updated: 0, kept: 0, unchanged: 0 }
    const existing = notes.general(projectId).filter((entry) => entry.typeKey === 'note')
    const known = this.sources.forProject(projectId)
    const bySource = new Map(known.map((source) => [source.key, source]))
    const taken = new Set(known.map((source) => source.noteId))
    const keys = new Set(files.map((file) => `${vault}/${file.key}`))
    const folders = this.folders(projectId)

    const titles = new Map<string, string>()
    for (const entry of bible.list(projectId)) titles.set(spelled(entry.title), entry.id)
    for (const entry of existing) titles.set(spelled(entry.title), entry.id)

    const placed: Placed[] = []
    const settled: (Placed & { source: NoteSource })[] = []
    const writes: (Placed & { linked?: DocNode; source: NoteSource; fresh: boolean })[] = []
    const adopted: (Placed & { source: NoteSource })[] = []
    for (const file of files) {
      const key = `${vault}/${file.key}`
      const stored = bySource.get(key) ?? this.moved(known, keys, file, existing)
      const source = stored ?? this.adopted(projectId, file, existing, taken, key)
      if (source) {
        if (source.key !== key) this.sources.rename(source.noteId, key)
        placed.push({ file, id: source.noteId })
        if (!stored) {
          adopted.push({ file, id: source.noteId, source })
          result.unchanged += 1
        } else if (source.sourceHash === file.hash) {
          settled.push({ file, id: source.noteId, source: { ...source, key } })
        }
        else if (this.bodyHash(source.noteId) !== source.bodyHash) result.kept += 1
        else {
          const entry = { file, id: source.noteId, source: { ...source, key } }
          writes.push({ ...entry, fresh: false })
        }
        continue
      }
      const id = notes.createGeneral(projectId, {
        typeKey: 'note',
        folderId: folders(file.folder ? `${vault}/${file.folder}` : vault),
        title: file.title
      }).id
      placed.push({ file, id })
      writes.push({
        file,
        id,
        source: { noteId: id, key, sourceHash: file.hash, bodyHash: '' },
        fresh: true
      })
    }

    const find = linkFinder(placed, titles)
    const resolved = (file: Held, body: DocNode) =>
      resolveLinks(body, (target) => find(file, target))

    for (const { file, id, source } of adopted) {
      if (this.bodyHash(id) !== this.hashed(resolved(file, file.body))) {
        this.sources.save(projectId, { ...source, bodyHash: '' })
      }
    }

    for (const entry of settled) {
      const { bodyHash } = entry.source
      const held = notes.get(entry.id).body
      const linked =
        held && this.hashed(held) === bodyHash
          ? withNewLinks(entry.file.body, held, (target) => find(entry.file, target))
          : null
      if (linked && this.hashed(linked) !== bodyHash) {
        writes.push({ ...entry, linked, fresh: false })
      } else result.unchanged += 1
    }

    for (const { file, id, linked, source, fresh } of writes) {
      notes.saveBody(id, linked ?? resolved(file, file.body))
      this.sources.save(projectId, { ...source, sourceHash: file.hash, bodyHash: this.bodyHash(id) })
      if (fresh) result.added += 1
      else result.updated += 1
    }
    return result
  }

  private bodyHash(noteId: string): string {
    return this.hashed(this.services.notes.get(noteId).body)
  }

  private hashed(body: DocNode | null): string {
    return digest(JSON.stringify(body ? shape(body) : null))
  }

  private moved(
    known: NoteSource[],
    keys: Set<string>,
    file: Held,
    existing: NoteEntry[]
  ): NoteSource | undefined {
    const at = known.findIndex(
      (source) =>
        !keys.has(source.key) &&
        source.sourceHash === file.hash &&
        existing.some((entry) => entry.id === source.noteId && entry.title === file.title)
    )
    return at < 0 ? undefined : known.splice(at, 1)[0]
  }

  private adopted(
    projectId: string,
    file: Held,
    existing: NoteEntry[],
    taken: Set<string>,
    key: string
  ): NoteSource | undefined {
    const wanted = words(resolveLinks(file.body, () => null))
    const found = existing.find(
      (entry) =>
        !taken.has(entry.id) &&
        fold(entry.title) === fold(file.title) &&
        words(this.services.notes.get(entry.id).body) === wanted
    )
    if (!found) return undefined
    taken.add(found.id)
    const bodyHash = this.bodyHash(found.id)
    const source = { noteId: found.id, key, sourceHash: file.hash, bodyHash }
    this.sources.save(projectId, source)
    return source
  }

  private folders(projectId: string): (path: string) => string | null {
    const { notes } = this.services
    const found = notes.general(projectId).filter((entry) => entry.typeKey === 'folder')
    const paths = new Map<string, string | null>([['', null]])
    const reach = (path: string): string | null => {
      const cached = paths.get(path)
      if (cached !== undefined) return cached
      const parts = path.split('/')
      const title = [...parts[parts.length - 1]].slice(0, 200).join('').trim() || 'Folder'
      const parent = reach(parts.slice(0, -1).join('/'))
      let id: string | null | undefined = found.find(
        (entry) => entry.folderId === parent && fold(entry.title) === fold(title)
      )?.id
      if (!id) {
        if (parts.length > NOTE_LIMITS.generalDepth) id = parent
        else {
          id = notes.createGeneral(projectId, { typeKey: 'folder', folderId: parent, title }).id
          found.push(...notes.general(projectId).filter((entry) => entry.id === id))
        }
      }
      paths.set(path, id)
      return id
    }
    return reach
  }
}
