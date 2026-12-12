import { DEFAULT_PAGE_SIZE, pageMetrics } from '@shared/pageSetup'
import type { Direction } from '@shared/types'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useLibraryStore } from '../../../state/libraryStore'
import { PagesController } from './pagesExtension'

export function usePageSize(projectId: string) {
  const size = useLibraryStore(
    (state) => state.overview?.novels.find((novel) => novel.id === projectId)?.pageSize
  )
  const loaded = useLibraryStore((state) => state.overview !== null)
  const load = useLibraryStore((state) => state.load)
  useEffect(() => {
    if (!loaded) void load().catch(() => undefined)
  }, [loaded, load])
  return size ?? DEFAULT_PAGE_SIZE
}

export function usePages(projectId: string, direction: Direction, title: string | null) {
  const size = usePageSize(projectId)
  const metrics = useMemo(() => pageMetrics(size), [size])
  const controller = useRef<PagesController | null>(null)
  if (!controller.current) controller.current = new PagesController({ metrics, direction, title })
  const current = controller.current
  useEffect(() => {
    current.configure({ metrics, direction, title })
  }, [current, metrics, direction, title])
  const sheet = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return
      element.style.setProperty('--page-width', `${metrics.widthPx}px`)
      element.style.setProperty('--page-height', `${metrics.heightPx}px`)
      element.style.setProperty('--page-margin', `${metrics.marginPx}px`)
    },
    [metrics]
  )
  return { controller: current, sheet }
}
