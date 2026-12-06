import { relabelDoc } from '@shared/notes'
import { countWords, plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import type { Db } from '../db/db'
import { ItemLinksRepo } from '../repos/itemLinksRepo'
import { ItemsRepo } from '../repos/itemsRepo'

export function relabelMentions(db: Db, targetId: string, title: string): void {
  const items = new ItemsRepo(db)
  for (const sourceId of new ItemLinksRepo(db).mentioning(targetId)) {
    const stored = items.body(sourceId)
    if (stored === null) continue
    const { doc, changed } = relabelDoc(JSON.parse(stored) as DocNode, targetId, title)
    if (!changed) continue
    const text = plainText(doc)
    items.rewriteBody(sourceId, { json: JSON.stringify(doc), text, wordCount: countWords(text) })
  }
}
