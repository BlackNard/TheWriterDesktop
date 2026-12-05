import { useCallback, useEffect, useState } from 'react'
import { errorKey } from '../../errors'
import { useManuscriptStore } from '../../state/manuscriptStore'

export function useManuscript(projectId: string) {
  const load = useManuscriptStore((state) => state.load)
  const items = useManuscriptStore((state) =>
    state.projectId === projectId ? state.items : null
  )
  const failure = useManuscriptStore((state) => state.failure)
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

  return { items, failure, loadFailure, reload }
}
