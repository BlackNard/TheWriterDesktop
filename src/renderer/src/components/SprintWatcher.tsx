import { sprintDeadline } from '@shared/sprints'
import { useEffect } from 'react'
import { useSprintStore } from '../state/sprintStore'

const TICK_MS = 500
const RETRY_MS = 5000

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
      due = Date.now() + RETRY_MS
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
