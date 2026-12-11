import type { BreakAddress } from '@shared/pageAddress'
import { DEFAULT_PAGE_SIZE, pageMetrics } from '@shared/pageSetup'
import { chaptersOf } from '@shared/outline'
import { getSchema } from '@tiptap/core'
import { getApi } from '../../../api'
import { editorExtensions } from '../editorExtensions'
import { bodyKey } from '../useTextEditor'
import { pendingValue } from '../../../state/autosave'
import { loadBody } from '../ChapterEditor'
import { PageMirror } from './PageMirror'

const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] }

export async function exportLayout(
  projectId: string,
  chapterId: string | null
): Promise<Record<string, BreakAddress[]>> {
  const api = getApi()
  const [items, overview] = await Promise.all([
    api.manuscript.list(projectId),
    api.library.overview()
  ])
  const all = chaptersOf(items)
  const wanted = chapterId === null ? all : all.filter((chapter) => chapter.id === chapterId)
  const size = overview.novels.find((novel) => novel.id === projectId)?.pageSize ?? DEFAULT_PAGE_SIZE
  const metrics = pageMetrics(size)
  const schema = getSchema(editorExtensions(() => ''))
  const pages: Record<string, BreakAddress[]> = {}
  for (const chapter of wanted) {
    const body = await loadBody(chapter.id)
    if (pendingValue(bodyKey(chapter.id))) throw new Error('A chapter has changes that are not saved yet')
    const doc = schema.nodeFromJSON(body ?? EMPTY)
    const mirror = new PageMirror(schema, metrics, chapter.direction, chapter.title)
    try {
      const layout = await mirror.layout(doc)
      pages[chapter.id] = layout.breaks.map((entry) => entry.address)
    } finally {
      mirror.destroy()
    }
  }
  return pages
}
