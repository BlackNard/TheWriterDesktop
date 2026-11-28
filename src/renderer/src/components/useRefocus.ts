import { useCallback, useEffect, useRef, type RefObject } from 'react'

export function useRefocus(busy: boolean, target: RefObject<HTMLElement | null>): () => void {
  const wanted = useRef(false)

  useEffect(() => {
    if (busy || !wanted.current) return
    wanted.current = false
    if (document.activeElement === document.body) target.current?.focus()
  }, [busy, target])

  return useCallback(() => {
    wanted.current = true
  }, [])
}
