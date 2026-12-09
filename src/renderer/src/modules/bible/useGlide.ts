import { useLayoutEffect, type RefObject } from 'react'

export function useGlide(list: RefObject<HTMLElement | null>, active: string) {
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const place = () => {
      const tab = element.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      if (!tab) return
      element.style.setProperty('--tab-x', `${tab.offsetLeft}px`)
      element.style.setProperty('--tab-w', `${tab.offsetWidth}px`)
    }
    place()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(element)
    return () => observer.disconnect()
  }, [list, active])
}
