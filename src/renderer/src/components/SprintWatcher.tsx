import { sprintDeadline } from '@shared/sprints'
import { useEffect } from 'react'
import { SPRINT_RETRY_MS, useSprintStore } from '../state/sprintStore'

const TICK_MS = 500

export function SprintWatcher() {
  const id = useSprintStore((state) => state.sprint?.id)
  const deadline = useSprintStore((state) => (state.sprint ? sprintDeadline(state.sprint) : 0))

  useEffect(() => {
    void useSprintStore.getState().load()
  }, [])

  useEffect(() => {
    if (!id) return
    let due = deadline
    const check = () => {
      if (Date.now() < due) return
      due = Date.now() + SPRINT_RETRY_MS
      useSprintStore
        .getState()
        .finish()
        .catch(() => undefined)
    }
    check()
    const timer = setInterval(check, TICK_MS)
    return () => clearInterval(timer)
  }, [id, deadline])

  return null
}
