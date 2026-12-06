import { randomUUID } from 'node:crypto'
import { PROFILE_LIMITS } from '@shared/profiles'
import type { ProfileImage } from '@shared/types'
import { rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ItemImagesRepo, type ImageRow } from '../repos/itemImagesRepo'
import { ItemsRepo } from '../repos/itemsRepo'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'
import { dataUrl, toPicture, type PrepareImage } from './pictures'

function requireCaption(raw: unknown): string {
  if (typeof raw !== 'string') throw new ValidationError('A caption must be text')
  const caption = rejectNull(raw).trim()
  if ([...caption].length > PROFILE_LIMITS.caption) {
    throw new ValidationError(`A caption can be at most ${PROFILE_LIMITS.caption} characters`)
  }
  return caption
}

function toImage(row: ImageRow): ProfileImage {
  return {
    id: row.id,
    itemId: row.itemId,
    caption: row.caption,
    url: dataUrl(row),
    position: row.position
  }
}

export class ProfileImageService {
  private readonly rows: ItemImagesRepo
  private readonly items: ItemsRepo
  private readonly projects: ProjectsRepo
  private readonly now: () => Date
  private readonly newId: () => string
  private readonly prepare: PrepareImage

  constructor(
    private readonly db: Db,
    deps: { now?: () => Date; newId?: () => string; prepareImage?: PrepareImage } = {}
  ) {
    this.rows = new ItemImagesRepo(db)
    this.items = new ItemsRepo(db)
    this.projects = new ProjectsRepo(db)
    this.now = deps.now ?? (() => new Date())
    this.newId = deps.newId ?? (() => randomUUID())
    this.prepare = deps.prepareImage ?? ((bytes) => bytes)
  }

  list(itemId: string): ProfileImage[] {
    return this.rows.forItem(this.requireProfile(itemId)).map(toImage)
  }

  add(itemId: string, bytes: unknown, caption: unknown = ''): ProfileImage[] {
    const owner = this.requireProfile(itemId)
    const text = requireCaption(caption)
    const picture = toPicture(bytes, this.prepare)
    return this.db.transaction(() => {
      if (this.rows.count(owner) >= PROFILE_LIMITS.images) {
        throw new ValidationError(`A profile can hold at most ${PROFILE_LIMITS.images} pictures`)
      }
      const timestamp = this.now().toISOString()
      this.rows.insert(
        {
          ...picture,
          id: this.newId(),
          itemId: owner,
          caption: text,
          position: this.rows.count(owner)
        },
        timestamp
      )
      this.touch(owner, timestamp)
      return this.rows.forItem(owner).map(toImage)
    })
  }

  setCaption(id: string, caption: unknown): ProfileImage {
    const row = this.require(id)
    const text = requireCaption(caption)
    this.rows.setCaption(row.id, text)
    this.touch(row.itemId, this.now().toISOString())
    return toImage({ ...row, caption: text })
  }

  remove(id: string): ProfileImage[] {
    const row = this.require(id)
    return this.db.transaction(() => {
      this.rows.remove(row.id)
      this.rows.renumber(row.itemId)
      this.touch(row.itemId, this.now().toISOString())
      return this.rows.forItem(row.itemId).map(toImage)
    })
  }

  private require(id: string): ImageRow {
    const row = this.rows.find(requireId(id))
    if (!row) throw new NotFoundError(`Unknown picture: ${id}`)
    return row
  }

  private requireProfile(itemId: string): string {
    const item = this.items.find(requireId(itemId))
    if (!item || item.kind !== 'entity') throw new NotFoundError(`Unknown profile: ${itemId}`)
    return item.id
  }

  private touch(itemId: string, timestamp: string): void {
    const item = this.items.find(itemId)
    if (item) this.projects.touch(item.projectId, timestamp)
  }
}
