import type { ManuscriptPatch } from '@shared/types'
import { useState } from 'react'
import { flushSave, pendingValue, queueSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'

type TextKey = 'title' | 'synopsis' | 'purpose' | 'emotionalGoal'

export function useSavedField(id: string, key: TextKey, stored: string) {
  const saveKey = `field:${id}:${key}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(saveKey) ?? null)
  const update = useManuscriptStore((state) => state.update)

  return {
    value: draft ?? stored,
    onChange(event: { target: { value: string } }) {
      const { value } = event.target
      setDraft(value)
      if (key === 'title' && !value.trim()) return
      queueSave(saveKey, value, (latest) => update(id, { [key]: latest } as ManuscriptPatch))
    },
    onBlur() {
      void flushSave(saveKey).then(
        () => setDraft(null),
        () => undefined
      )
    }
  }
}
