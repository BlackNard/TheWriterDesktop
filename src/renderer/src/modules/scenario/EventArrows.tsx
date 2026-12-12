import { useId, useLayoutEffect, useRef, useState } from 'react'
import { arrowPath, type Box } from './arrowPath'

function boxOf(card: HTMLElement): Box {
  return {
    x: card.offsetLeft,
    y: card.offsetTop,
    width: card.offsetWidth,
    height: card.offsetHeight
  }
}

export function EventArrows() {
  const marker = useId()
  const layer = useRef<SVGSVGElement>(null)
  const [paths, setPaths] = useState<string[]>([])
  const [, setResized] = useState(0)

  useLayoutEffect(() => {
    const list = layer.current?.parentElement
    if (!list) return
    const boxes = [...list.querySelectorAll<HTMLElement>(':scope > li')].map(boxOf)
    const next = boxes.slice(1).map((box, index) => arrowPath(boxes[index], box))
    setPaths((now) => (now.join('|') === next.join('|') ? now : next))
  })

  useLayoutEffect(() => {
    const list = layer.current?.parentElement
    if (!list || typeof ResizeObserver === 'undefined') return
    const watcher = new ResizeObserver(() => setResized((count) => count + 1))
    watcher.observe(list)
    for (const card of list.querySelectorAll(':scope > li')) watcher.observe(card)
    return () => watcher.disconnect()
  }, [paths.length])

  return (
    <svg ref={layer} className="event-arrows" aria-hidden="true">
      <defs>
        <marker
          id={marker}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path className="event-arrow-head" d="M 0 0 L 10 5 L 0 10 z" />
        </marker>
      </defs>
      {paths.map((path, index) => (
        <path key={index} className="event-arrow" d={path} markerEnd={`url(#${marker})`} />
      ))}
    </svg>
  )
}
