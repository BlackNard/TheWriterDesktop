import { randomUUID } from 'node:crypto'
import { holdsText } from '@shared/manuscript'
import type {
  DocNode,
  ManuscriptDocument,
  Restored,
  Snapshot,
  SnapshotDocument,
  SnapshotKind
} from '@shared/types'
import { normalizeTitle, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { SnapshotsRepo, type SnapshotRow } from '../repos/snapshotsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import type { ManuscriptService } from './manuscriptService'

const EMPTY_PAGE: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] }

function summary({ body: _body, ...snapshot }: SnapshotRow): Snapshot {
  return snapshot
}

function parse(body: string): DocNode {
  return JSON.parse(body) as DocNode
}

export class SnapshotService {
  private readonly snapshots: SnapshotsRepo
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    private readonly manuscript: ManuscriptService,
    deps: { now?: () => Date; newId?: () => string } = {}
  ) {
    this.snapshots = new SnapshotsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
  }

  list(itemId: string): Snapshot[] {
    return this.snapshots.list(this.requirePage(itemId).id)
  }

  get(id: string): SnapshotDocument {
    const row = this.require(id)
    return { ...summary(row), body: parse(row.body) }
  }

  create(itemId: string, name: unknown): Snapshot {
    const title = normalizeTitle(name)
    return this.db.transaction(() => this.keep(this.requirePage(itemId), 'manual', title))
  }

  remove(id: string): void {
    this.snapshots.delete(this.require(id).id)
  }

  restore(id: string): Restored {
    return this.db.transaction(() => {
      const row = this.require(id)
      const backup = this.keep(this.requirePage(row.itemId), 'restore', '')
      const body = parse(row.body)
      const saved = this.manuscript.replaceBody(row.itemId, body)
      return { body, saved, backup }
    })
  }

  private keep(page: ManuscriptDocument, kind: SnapshotKind, name: string): Snapshot {
    const row: SnapshotRow = {
      id: this.newId(),
      itemId: page.id,
      kind,
      name,
      wordCount: page.wordCount,
      createdAt: this.now().toISOString(),
      body: JSON.stringify(page.body ?? EMPTY_PAGE)
    }
    this.snapshots.insert(row)
    return summary(row)
  }

  private requirePage(itemId: string): ManuscriptDocument {
    const page = this.manuscript.get(itemId)
    if (!holdsText(page.typeKey)) throw new ValidationError('A planning card holds no text')
    return page
  }

  private require(id: string): SnapshotRow {
    const row = this.snapshots.find(requireId(id))
    if (!row) throw new NotFoundError(`Unknown snapshot: ${id}`)
    return row
  }
}
