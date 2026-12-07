import { useEffect, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex]:not([tabindex="-1"])'

export function useKeptFocus(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = root.current!
    let last: HTMLElement | null = null
    let path: HTMLElement[] = []
    const remember = (event: FocusEvent) => {
      last = event.target as HTMLElement
      path = []
      for (let node = last.parentElement; node && node !== element; node = node.parentElement) {
        path.push(node)
      }
    }
    const forget = () => {
      last = null
    }
    const observer = new MutationObserver((records) => {
      const focused = last
      if (!focused || document.activeElement !== document.body) return
      const removed = records.some((record) =>
        [...record.removedNodes].some((node) => node.contains(focused))
      )
      if (!removed) return
      if (focused.isConnected) {
        focused.focus()
        return
      }
      for (const parent of [...path, element]) {
        const next = parent.isConnected && parent.querySelector<HTMLElement>(FOCUSABLE)
        if (next) {
          next.focus()
          return
        }
      }
    })
    element.addEventListener('focusin', remember)
    element.addEventListener('pointerdown', forget)
    observer.observe(element, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('focusin', remember)
      element.removeEventListener('pointerdown', forget)
    }
  }, [root])
}
