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

  replaceText(itemId: string, tags: readonly string[]): void {
    this.db.run("DELETE FROM item_tags WHERE item_id = ? AND source = 'text'", itemId)
    for (const tag of tags) {
      this.db.run(
        "INSERT INTO item_tags (item_id, tag, search_tag, source) VALUES (?, ?, ?, 'text')",
        itemId,
        tag,
        foldForSearch(tag)
      )
    }
  }

  forProject(projectId: string): Map<string, string[]> {
    const tags = new Map<string, string[]>()
    const rows = this.db.all<{ itemId: string; tag: string }>(
      `SELECT item_tags.item_id AS itemId, item_tags.tag AS tag
       FROM item_tags JOIN items ON items.id = item_tags.item_id
       WHERE items.project_id = ?
       ORDER BY item_tags.rowid`,
      projectId
    )
    for (const { itemId, tag } of rows) {
      const own = tags.get(itemId)
      if (!own) tags.set(itemId, [tag])
      else if (!own.some((known) => known.toLowerCase() === tag.toLowerCase())) own.push(tag)
    }
    return tags
  }
}
