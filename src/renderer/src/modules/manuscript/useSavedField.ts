import type { TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptPatch } from '@shared/types'
import { useRef, useState } from 'react'
import { flushSave, pendingValue, queueSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'

type TextKey = 'title' | keyof typeof TEXT_LIMITS

export function useSavedField(id: string, key: TextKey, stored: string) {
  const saveKey = `field:${id}:${key}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(saveKey) ?? null)
  const update = useManuscriptStore((state) => state.update)
  const edits = useRef(0)
  const atFocus = useRef(stored)

  function queue(value: string) {
    queueSave(saveKey, value, (latest) => update(id, { [key]: latest } as ManuscriptPatch))
  }

  return {
    value: draft ?? stored,
    onFocus() {
      const value = draft ?? stored
      if (value.trim()) atFocus.current = value
    },
    onChange(event: { target: { value: string } }) {
      const { value } = event.target
      edits.current += 1
      setDraft(value)
      if (key === 'title' && !value.trim()) return
      queue(value)
    },
    onBlur() {
      if (key === 'title' && draft !== null && !draft.trim()) queue(atFocus.current)
      const seen = edits.current
      void flushSave(saveKey).then(
        () => {
          if (edits.current === seen) setDraft(null)
        },
        () => undefined
      )
    }
  }
}
