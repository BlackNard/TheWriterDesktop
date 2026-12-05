import type { ItemLink } from '@shared/types'
import { rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemLinksRepo } from '../repos/itemLinksRepo'
import { ItemsRepo, type ItemRow } from '../repos/itemsRepo'
import { ItemTagsRepo } from '../repos/itemTagsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

const MAX_TAGS = 50
const MAX_TAG_LENGTH = 50
const MAX_LABEL_LENGTH = 100

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) throw new ValidationError('Tags must be a list')
  const tags = new Map<string, string>()
  for (const entry of raw) {
    if (typeof entry !== 'string') throw new ValidationError('A tag must be text')
    const tag = rejectNull(entry).trim().replace(/^#+/, '').trim()
    if (tag.length === 0 || [...tag].length > MAX_TAG_LENGTH) {
      throw new ValidationError(`A tag must be 1 to ${MAX_TAG_LENGTH} characters`)
    }
    const key = tag.toLowerCase()
    if (!tags.has(key)) tags.set(key, tag)
  }
  if (tags.size > MAX_TAGS) throw new ValidationError(`An item can have at most ${MAX_TAGS} tags`)
  return [...tags.values()]
}

function normalizeLabel(raw: unknown): string {
  if (typeof raw !== 'string') throw new ValidationError('A label must be text')
  const label = rejectNull(raw).trim()
  if ([...label].length > MAX_LABEL_LENGTH) {
    throw new ValidationError(`A label can be at most ${MAX_LABEL_LENGTH} characters`)
  }
  return label
}

export class ConnectionsService {
  private readonly items: ItemsRepo
  private readonly tagRows: ItemTagsRepo
  private readonly linkRows: ItemLinksRepo

  constructor(private readonly db: Db) {
    this.items = new ItemsRepo(db)
    this.tagRows = new ItemTagsRepo(db)
    this.linkRows = new ItemLinksRepo(db)
  }

  tags(itemId: string): string[] {
    return this.tagRows.manual(this.require(itemId).id)
  }

  setTags(itemId: string, raw: unknown): string[] {
    const { id } = this.require(itemId)
    const tags = normalizeTags(raw)
    this.db.transaction(() => this.tagRows.replaceManual(id, tags))
    return this.tagRows.manual(id)
  }

  links(itemId: string): ItemLink[] {
    return this.linkRows.touching(this.require(itemId).id)
  }

  link(sourceId: string, targetId: string, label: unknown): ItemLink[] {
    const source = this.require(sourceId)
    const target = this.require(targetId)
    if (source.id === target.id) throw new ValidationError('An item cannot link to itself')
    if (source.projectId !== target.projectId) {
      throw new ValidationError('Both items must belong to the same project')
    }
    this.linkRows.add({
      sourceId: source.id,
      targetId: target.id,
      kind: 'relation',
      label: normalizeLabel(label)
    })
    return this.linkRows.touching(source.id)
  }

  unlink(sourceId: string, targetId: string, label: unknown): ItemLink[] {
    const source = this.require(sourceId)
    this.linkRows.remove({
      sourceId: source.id,
      targetId: this.require(targetId).id,
      kind: 'relation',
      label: normalizeLabel(label)
    })
    return this.linkRows.touching(source.id)
  }

  private require(id: string): ItemRow {
    const item = this.items.find(requireId(id))
    if (!item) throw new NotFoundError(`Unknown item: ${id}`)
    return item
  }
}
