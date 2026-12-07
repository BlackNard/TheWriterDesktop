import type { Db } from '../db/db'
import type { Picture } from './libraryRepo'

export interface ImageRow extends Picture {
  id: string
  itemId: string
  caption: string
  position: number
}

const SELECT_IMAGES = `
  SELECT id, item_id AS itemId, mime, bytes, caption, position FROM item_images
`

export class ItemImagesRepo {
  constructor(private readonly db: Db) {}

  forItem(itemId: string): ImageRow[] {
    return this.db
      .all<ImageRow>(`${SELECT_IMAGES} WHERE item_id = ? ORDER BY position, rowid`, itemId)
      .map((row) => ({ ...row }))
  }

  find(id: string): ImageRow | undefined {
    const row = this.db.get<ImageRow>(`${SELECT_IMAGES} WHERE id = ?`, id)
    return row && { ...row }
  }

  count(itemId: string): number {
    return this.db.get<{ total: number }>(
      'SELECT count(*) AS total FROM item_images WHERE item_id = ?',
      itemId
    )!.total
  }

  insert(image: ImageRow, createdAt: string): void {
    this.db.run(
      `INSERT INTO item_images (id, item_id, mime, bytes, caption, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      image.id,
      image.itemId,
      image.mime,
      image.bytes,
      image.caption,
      image.position,
      createdAt
    )
  }

  setCaption(id: string, caption: string): void {
    this.db.run('UPDATE item_images SET caption = ? WHERE id = ?', caption, id)
  }

  remove(id: string): void {
    this.db.run('DELETE FROM item_images WHERE id = ?', id)
  }

  renumber(itemId: string): void {
    this.forItem(itemId).forEach((image, position) => {
      this.db.run('UPDATE item_images SET position = ? WHERE id = ?', position, image.id)
    })
  }
}
