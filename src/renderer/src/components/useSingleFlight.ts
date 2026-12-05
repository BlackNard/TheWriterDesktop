import { useRef, useState } from 'react'
import { errorKey } from '../errors'

export function useSingleFlight() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  async function run(task: () => Promise<void>): Promise<void> {
    if (running.current) return
    running.current = true
    setBusy(true)
    setFailure(null)
    try {
      await task()
    } catch (error) {
      setFailure(errorKey(error))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const forget = () => setFailure(null)

  return { busy, failure, run, forget, isRunning: () => running.current }
}
