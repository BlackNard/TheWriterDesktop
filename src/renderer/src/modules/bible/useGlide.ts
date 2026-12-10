import { useLayoutEffect, type RefObject } from 'react'

export function useGlide(list: RefObject<HTMLElement | null>, active: string) {
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const place = () => {
      const tabs = [...element.querySelectorAll<HTMLElement>('[role="tab"]')]
      const tab = tabs.find((candidate) => candidate.getAttribute('aria-selected') === 'true')
      if (!tab) return
      const wrapped = tabs.some((candidate) => candidate.offsetTop !== tabs[0].offsetTop)
      element.style.setProperty('--tab-x', `${tab.offsetLeft}px`)
      element.style.setProperty('--tab-w', wrapped ? '0px' : `${tab.offsetWidth}px`)
    }
    place()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(element)
    element.querySelectorAll('[role="tab"]').forEach((tab) => observer.observe(tab))
    return () => observer.disconnect()
  }, [list, active])
}
