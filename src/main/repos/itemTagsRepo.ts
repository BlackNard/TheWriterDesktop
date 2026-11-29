import { foldForSearch } from '@shared/text'
import type { Db } from '../db/db'

export class ItemTagsRepo {
  constructor(private readonly db: Db) {}

  manual(itemId: string): string[] {
    return this.db
      .all<{ tag: string }>(
        "SELECT tag FROM item_tags WHERE item_id = ? AND source = 'manual' ORDER BY rowid",
        itemId
      )
      .map((row) => row.tag)
  }

  replaceManual(itemId: string, tags: readonly string[]): void {
    this.db.run("DELETE FROM item_tags WHERE item_id = ? AND source = 'manual'", itemId)
    for (const tag of tags) {
      this.db.run(
        'INSERT INTO item_tags (item_id, tag, search_tag) VALUES (?, ?, ?)',
        itemId,
        tag,
        foldForSearch(tag)
      )
    }
  }
}
