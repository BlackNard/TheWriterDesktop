import { useCallback, useEffect, useState } from 'react'
import { errorKey } from '../../errors'
import { useBibleStore } from '../../state/bibleStore'

export function useBible(projectId: string) {
  const load = useBibleStore((state) => state.load)
  const entries = useBibleStore((state) => (state.projectId === projectId ? state.entries : null))
  const [loadFailure, setLoadFailure] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoadFailure(null)
    try {
      await load(projectId)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [load, projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { entries, loadFailure, reload }
}
