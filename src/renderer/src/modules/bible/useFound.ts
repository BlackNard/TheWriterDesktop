import { useEffect, useState } from 'react'
import { getApi } from '../../api'

const PAUSE_MS = 250

export function useFound(projectId: string, query: string): Set<string> | null | 'failed' {
  const [answer, setAnswer] = useState<{ query: string; ids: Set<string> | 'failed' } | null>(null)
  const typed = query.trim()
  useEffect(() => {
    if (typed === '') return
    let current = true
    const timer = setTimeout(() => {
      getApi()
        .bible.search(projectId, typed)
        .then(
          (ids) => current && setAnswer({ query: typed, ids: new Set(ids) }),
          () => current && setAnswer({ query: typed, ids: 'failed' })
        )
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [projectId, typed])
  if (typed === '') return null
  return answer?.query === typed ? answer.ids : new Set()
}
