import type { Restored } from '@shared/types'
import { getApi } from '../../api'
import { flushSave } from '../../state/autosave'
import { trackSave } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWritingStore } from '../../state/writingStore'
import { readable } from './readable'
import { bodyKey } from './useTextEditor'

export class UnsavedText extends Error {}

export class UnreadableSnapshot extends Error {}

const running = new Map<string, Promise<void>>()

export function restoreSettled(itemId: string): Promise<void> {
  return running.get(itemId) ?? Promise.resolve()
}

async function replaceText(itemId: string, snapshotId: string): Promise<Restored> {
  await flushSave(bodyKey(itemId)).catch(() => {
    throw new UnsavedText()
  })
  const { snapshots } = getApi()
  if (!readable((await snapshots.get(snapshotId)).body)) throw new UnreadableSnapshot()
  const restored = await snapshots.restore(snapshotId)
  useManuscriptStore.getState().bodySaved(itemId, restored.saved)
  useWritingStore.getState().saved(restored.saved)
  return restored
}

export function restoreSnapshot(itemId: string, snapshotId: string): Promise<Restored> {
  const restore = replaceText(itemId, snapshotId)
  const forget = () => {
    running.delete(itemId)
  }
  const settled = restore.then(forget, forget)
  running.set(itemId, settled)
  void trackSave(settled)
  return restore
}
