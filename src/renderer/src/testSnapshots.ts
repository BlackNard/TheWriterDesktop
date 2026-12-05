import { WriterError, type WriterApi } from '@shared/ipc'
import type { DocNode, Snapshot, SnapshotDocument, SnapshotKind } from '@shared/types'
import { vi } from 'vitest'
import type { fakeManuscript } from './testManuscript'

type Api = WriterApi['snapshots']

const EMPTY: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] }

export function fakeSnapshots(manuscript: ReturnType<typeof fakeManuscript>) {
  let kept: SnapshotDocument[] = []
  let taken = 0

  const require = (id: string): SnapshotDocument => {
    const found = kept.find((snapshot) => snapshot.id === id)
    if (!found) throw new WriterError('not_found', `Unknown snapshot: ${id}`)
    return found
  }
  const summary = ({ id, itemId, kind, name, wordCount, createdAt }: SnapshotDocument): Snapshot => ({
    id,
    itemId,
    kind,
    name,
    wordCount,
    createdAt
  })
  const keep = async (itemId: string, kind: SnapshotKind, name: string) => {
    const page = await manuscript.get(itemId)
    taken += 1
    const snapshot: SnapshotDocument = {
      id: `snapshot-${taken}`,
      itemId,
      kind,
      name,
      wordCount: page.wordCount,
      createdAt: '2026-12-05T09:30:00.000Z',
      body: structuredClone(page.body ?? EMPTY)
    }
    kept = [snapshot, ...kept]
    return summary(snapshot)
  }

  return {
    list: vi.fn<Api['list']>(async (itemId) =>
      kept.filter((snapshot) => snapshot.itemId === itemId).map(summary)
    ),
    get: vi.fn<Api['get']>(async (id) => structuredClone(require(id))),
    create: vi.fn<Api['create']>((itemId, name) => keep(itemId, 'manual', name.trim())),
    remove: vi.fn<Api['remove']>(async (id) => {
      require(id)
      kept = kept.filter((snapshot) => snapshot.id !== id)
    }),
    restore: vi.fn<Api['restore']>(async (id) => {
      const { itemId, body } = require(id)
      const backup = await keep(itemId, 'restore', '')
      const saved = manuscript.place(itemId, body)
      return { body: structuredClone(body), saved, backup }
    })
  }
}
