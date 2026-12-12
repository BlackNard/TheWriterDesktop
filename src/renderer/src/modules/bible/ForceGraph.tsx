import {
  createSim,
  isAsleep,
  nodeRadius,
  reheat,
  setPull,
  settle,
  syncSim,
  tickSim,
  type Sim
} from '@shared/forceSim'
import { fitView } from '@shared/fitView'
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref
} from 'react'

export interface GraphNode {
  id: string
  title: string
  kind: string
}

export interface GraphEdge {
  key: string
  source: string
  target: string
  label: string
  relation: boolean
}

export interface GraphControls {
  zoomBy(factor: number): void
  reset(): void
}

const WIDTH = 800
const HEIGHT = 520
const MIN_ZOOM = 0.15
const FIT_MOST = 1.4
const MAX_ZOOM = 3.2
const LEAVE_MS = 360
const EASE = 0.2

const reduced = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const initial = (title: string) => [...title.trim()][0]?.toLocaleUpperCase() ?? '?'

interface View {
  x: number
  y: number
  k: number
  tx: number
  ty: number
  tk: number
  vx: number
  vy: number
}

export function ForceGraph(props: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  label: string
  controls?: Ref<GraphControls>
  fit?: boolean
  onOpen(id: string): void
}) {
  const { nodes, edges, onOpen } = props
  const [leaving, setLeaving] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({
    nodes: [],
    edges: []
  })
  const previous = useRef<{ nodes: GraphNode[]; edges: GraphEdge[] }>({ nodes: [], edges: [] })
  const svg = useRef<SVGSVGElement>(null)
  const world = useRef<SVGGElement>(null)
  const sim = useRef<Sim>(createSim())
  const view = useRef<View>({ x: 0, y: 0, k: 1, tx: 0, ty: 0, tk: 1, vx: 0, vy: 0 })
  const nodeEls = useRef(new Map<string, SVGGElement>())
  const edgeEls = useRef(new Map<string, SVGGElement>())
  const ghost = useRef(new Map<string, { x: number; y: number }>())
  const running = useRef(0)
  const lastFrame = useRef(0)
  const accumulator = useRef(0)
  const leaveTimer = useRef(0)
  const lastMove = useRef(0)
  const fitting = useRef(props.fit ?? false)
  const hover = useRef<string | null>(null)
  const drag = useRef<
    | { kind: 'node'; pointer: number; id: string; moved: number; startX: number; startY: number }
    | { kind: 'pan'; pointer: number; lastX: number; lastY: number }
    | null
  >(null)
  const adjacency = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const edge of edges) {
      if (!map.has(edge.source)) map.set(edge.source, new Set())
      if (!map.has(edge.target)) map.set(edge.target, new Set())
      map.get(edge.source)!.add(edge.target)
      map.get(edge.target)!.add(edge.source)
    }
    return map
  }, [edges])
  const adjacent = useRef(adjacency)
  adjacent.current = adjacency
  const open = useRef(onOpen)
  open.current = onOpen
  const edgesNow = useRef(edges)
  edgesNow.current = edges
  const leavingNow = useRef(leaving)
  leavingNow.current = leaving

  function paint() {
    const current = view.current
    const state = sim.current
    world.current?.setAttribute(
      'transform',
      `translate(${WIDTH / 2 + current.x} ${HEIGHT / 2 + current.y}) scale(${current.k})`
    )
    const from = props.fit ? 0.15 : 0.45
    const fade = Math.min(1, Math.max(0, (current.k - from) / 0.35))
    for (const [id, element] of nodeEls.current) {
      const node = state.nodes.get(id)
      const spot = node ?? ghost.current.get(id)
      if (!spot) continue
      element.setAttribute('transform', `translate(${spot.x.toFixed(2)} ${spot.y.toFixed(2)})`)
      const text = element.querySelector('.graph-name')
      if (text) text.setAttribute('opacity', fade.toFixed(2))
    }
    const place = (edge: GraphEdge, element: SVGGElement) => {
      const from = state.nodes.get(edge.source) ?? ghost.current.get(edge.source)
      const to = state.nodes.get(edge.target) ?? ghost.current.get(edge.target)
      if (!from || !to) return
      const line = element.firstElementChild
      line?.setAttribute('x1', from.x.toFixed(2))
      line?.setAttribute('y1', from.y.toFixed(2))
      line?.setAttribute('x2', to.x.toFixed(2))
      line?.setAttribute('y2', to.y.toFixed(2))
      const text = element.querySelector('text')
      if (text) {
        text.setAttribute('x', ((from.x + to.x) / 2).toFixed(2))
        text.setAttribute('y', ((from.y + to.y) / 2).toFixed(2))
      }
    }
    for (const edge of [...edgesNow.current, ...leavingNow.current.edges]) {
      const element = edgeEls.current.get(edge.key)
      if (element) place(edge, element)
    }
  }

  function aim() {
    if (!fitting.current) return
    const next = fitView([...sim.current.nodes.values()], WIDTH, HEIGHT, MIN_ZOOM, FIT_MOST)
    const current = view.current
    current.tx = next.x
    current.ty = next.y
    current.tk = next.k
  }

  function easeView(): boolean {
    const current = view.current
    if (reduced()) {
      current.x = current.tx
      current.y = current.ty
      current.k = current.tk
      return false
    }
    const panning = drag.current?.kind === 'pan'
    if (!panning && (Math.abs(current.vx) > 0.05 || Math.abs(current.vy) > 0.05)) {
      current.tx += current.vx
      current.ty += current.vy
      current.vx *= 0.92
      current.vy *= 0.92
    } else if (!panning) {
      current.vx = 0
      current.vy = 0
    }
    const gapX = current.tx - current.x
    const gapY = current.ty - current.y
    const gapK = current.tk - current.k
    current.x += gapX * EASE
    current.y += gapY * EASE
    current.k += gapK * EASE
    return (
      Math.abs(gapX) > 0.05 ||
      Math.abs(gapY) > 0.05 ||
      Math.abs(gapK) > 0.0005 ||
      Math.abs(current.vx) > 0.05 ||
      Math.abs(current.vy) > 0.05
    )
  }

  function frame(now = 0) {
    running.current = 0
    const elapsed = lastFrame.current === 0 ? 16 : now - lastFrame.current
    lastFrame.current = now
    accumulator.current = Math.min(accumulator.current + elapsed, 100)
    let steps = 0
    while (accumulator.current >= 16) {
      accumulator.current -= 16
      steps += 1
    }
    aim()
    const moving = easeView()
    for (let step = 0; step < steps && !isAsleep(sim.current); step += 1) tickSim(sim.current)
    paint()
    if (moving || !isAsleep(sim.current)) running.current = requestAnimationFrame(frame)
    else {
      lastFrame.current = 0
      accumulator.current = 0
    }
  }

  function kick() {
    if (running.current === 0) running.current = requestAnimationFrame(frame)
  }

  useLayoutEffect(() => {
    const before = previous.current
    const nowIds = new Set(nodes.map((node) => node.id))
    const gone = before.nodes.filter((node) => !nowIds.has(node.id))
    const nowKeys = new Set(edges.map((edge) => edge.key))
    const goneEdges = before.edges.filter((edge) => !nowKeys.has(edge.key))
    for (const node of gone) {
      const spot = sim.current.nodes.get(node.id)
      if (spot) ghost.current.set(node.id, { x: spot.x, y: spot.y })
    }
    previous.current = { nodes, edges }
    syncSim(
      sim.current,
      nodes.map((node) => node.id),
      edges.map((edge) => ({ source: edge.source, target: edge.target }))
    )
    const stale = leavingNow.current
    const keptNodes = stale.nodes.filter((node) => !nowIds.has(node.id))
    const keptEdges = stale.edges.filter((edge) => !nowKeys.has(edge.key))
    for (const node of stale.nodes) if (nowIds.has(node.id)) ghost.current.delete(node.id)
    const allNodes = [...keptNodes, ...gone.filter((node) => !keptNodes.some((kept) => kept.id === node.id))]
    const allEdges = [...keptEdges, ...goneEdges.filter((edge) => !keptEdges.some((kept) => kept.key === edge.key))]
    if (allNodes.length > 0 || allEdges.length > 0 || stale.nodes.length > 0 || stale.edges.length > 0) {
      setLeaving({ nodes: allNodes, edges: allEdges })
    }
    window.clearTimeout(leaveTimer.current)
    if (allNodes.length > 0 || allEdges.length > 0) {
      leaveTimer.current = window.setTimeout(() => {
        for (const node of allNodes) ghost.current.delete(node.id)
        setLeaving({ nodes: [], edges: [] })
      }, LEAVE_MS)
    }
  }, [nodes, edges])

  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])

  useLayoutEffect(() => {
    for (const [id, element] of nodeEls.current) {
      if (leaving.nodes.some((node) => node.id === id)) {
        requestAnimationFrame(() => {
          if (leavingNow.current.nodes.some((node) => node.id === id)) element.classList.add('leave')
        })
      } else if (element.classList.contains('leave')) {
        element.classList.remove('leave')
      } else if (element.classList.contains('enter')) {
        requestAnimationFrame(() => requestAnimationFrame(() => element.classList.remove('enter')))
      }
    }
    for (const [key, element] of edgeEls.current) {
      if (leaving.edges.some((edge) => edge.key === key)) {
        requestAnimationFrame(() => {
          if (leavingNow.current.edges.some((edge) => edge.key === key)) element.classList.add('leave')
        })
      } else if (element.classList.contains('leave')) {
        element.classList.remove('leave')
      } else if (element.classList.contains('enter')) {
        requestAnimationFrame(() => requestAnimationFrame(() => element.classList.remove('enter')))
      }
    }
    if (reduced()) {
      settle(sim.current, 500)
      aim()
      easeView()
      paint()
    } else {
      kick()
    }
  })

  const wheelNow = useRef(wheel)
  wheelNow.current = wheel
  useEffect(() => {
    const element = svg.current
    if (!element) return undefined
    const handler = (event: WheelEvent) => wheelNow.current(event)
    element.addEventListener('wheel', handler, { passive: false })
    return () => element.removeEventListener('wheel', handler)
  }, [])

  useEffect(
    () => () => {
      if (running.current) cancelAnimationFrame(running.current)
      running.current = 0
    },
    []
  )

  useImperativeHandle(
    props.controls,
    () => ({
      zoomBy(factor) {
        fitting.current = false
        const current = view.current
        current.tk = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.tk * factor))
        kick()
      },
      reset() {
        const current = view.current
        if (props.fit) {
          fitting.current = true
          current.vx = 0
          current.vy = 0
          kick()
          return
        }
        current.tk = 1
        current.tx = 0
        current.ty = 0
        current.vx = 0
        current.vy = 0
        kick()
      }
    }),
    []
  )

  function toWorld(clientX: number, clientY: number) {
    const box = svg.current!.getBoundingClientRect()
    const sx = ((clientX - box.left) / (box.width || WIDTH)) * WIDTH
    const sy = ((clientY - box.top) / (box.height || HEIGHT)) * HEIGHT
    const current = view.current
    return {
      x: (sx - WIDTH / 2 - current.x) / current.k,
      y: (sy - HEIGHT / 2 - current.y) / current.k,
      sx,
      sy
    }
  }

  function highlight(id: string | null) {
    hover.current = id
    const root = svg.current
    if (!root) return
    const near = id ? new Set([id, ...(adjacent.current.get(id) ?? [])]) : new Set<string>()
    if (id) root.setAttribute('data-hover', 'true')
    else root.removeAttribute('data-hover')
    for (const [key, element] of nodeEls.current) {
      element.classList.toggle('near', near.has(key))
      element.classList.toggle('hot', key === id)
    }
    for (const edge of edgesNow.current) {
      edgeEls.current.get(edge.key)?.classList.toggle('near', !!id && (edge.source === id || edge.target === id))
    }
  }

  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || drag.current) return
    fitting.current = false
    const target = (event.target as Element).closest<SVGGElement>('[data-node]')
    svg.current?.setPointerCapture?.(event.pointerId)
    if (target) {
      drag.current = {
        kind: 'node',
        pointer: event.pointerId,
        id: target.dataset.node!,
        moved: 0,
        startX: event.clientX,
        startY: event.clientY
      }
      const spot = toWorld(event.clientX, event.clientY)
      setPull(sim.current, target.dataset.node!, spot.x, spot.y)
      highlight(target.dataset.node!)
    } else {
      drag.current = { kind: 'pan', pointer: event.pointerId, lastX: event.clientX, lastY: event.clientY }
      view.current.vx = 0
      view.current.vy = 0
    }
    kick()
  }

  function move(event: ReactPointerEvent<SVGSVGElement>) {
    const state = drag.current
    if (!state || state.pointer !== event.pointerId) return
    lastMove.current = event.timeStamp
    if (state.kind === 'node') {
      state.moved = Math.max(state.moved, Math.hypot(event.clientX - state.startX, event.clientY - state.startY))
      const spot = toWorld(event.clientX, event.clientY)
      setPull(sim.current, state.id, spot.x, spot.y)
    } else {
      const box = svg.current!.getBoundingClientRect()
      const scale = WIDTH / (box.width || WIDTH)
      const dx = (event.clientX - state.lastX) * scale
      const dy = (event.clientY - state.lastY) * scale
      const current = view.current
      current.tx += dx
      current.ty += dy
      current.x = current.tx
      current.y = current.ty
      current.vx = dx
      current.vy = dy
      state.lastX = event.clientX
      state.lastY = event.clientY
    }
    kick()
  }

  function up(event: ReactPointerEvent<SVGSVGElement>, cancelled = false) {
    const state = drag.current
    if (!state || state.pointer !== event.pointerId) return
    drag.current = null
    if (state.kind === 'pan' && event.timeStamp - lastMove.current > 80) {
      view.current.vx = 0
      view.current.vy = 0
    }
    if (svg.current?.hasPointerCapture?.(event.pointerId)) svg.current.releasePointerCapture(event.pointerId)
    if (state?.kind === 'node') {
      setPull(sim.current, state.id, null)
      reheat(sim.current, 0.4)
      if (!cancelled && state.moved < 4) open.current(state.id)
    }
    kick()
  }

  function wheel(event: WheelEvent) {
    event.preventDefault()
    fitting.current = false
    const current = view.current
    const spot = toWorld(event.clientX, event.clientY)
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.tk * Math.exp(-event.deltaY * 0.0016)))
    current.tx = spot.sx - WIDTH / 2 - ((spot.sx - WIDTH / 2 - current.tx) / current.tk) * next
    current.ty = spot.sy - HEIGHT / 2 - ((spot.sy - HEIGHT / 2 - current.ty) / current.tk) * next
    current.tk = next
    kick()
  }

  const shownNodes = [...nodes, ...leaving.nodes.filter((node) => !nodes.some((now) => now.id === node.id))]
  const shownEdges = [...edges, ...leaving.edges.filter((edge) => !edges.some((now) => now.key === edge.key))]
  const degree = (id: string) => adjacency.get(id)?.size ?? 0

  return (
    <svg
      ref={svg}
      className="graph-canvas"
      role="group"
      aria-label={props.label}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(event) => up(event)}
      onPointerCancel={(event) => up(event, true)}
    >
      <g ref={world}>
        {shownEdges.map((edge) => (
          <g
            key={edge.key}
            className={edge.relation ? 'graph-edge enter' : 'graph-edge mention enter'}
            ref={(element) => {
              if (element) edgeEls.current.set(edge.key, element)
              else edgeEls.current.delete(edge.key)
            }}
          >
            <line />
            {edge.relation && (
              <text textAnchor="middle" dy={-6}>
                {edge.label}
              </text>
            )}
          </g>
        ))}
        {shownNodes.map((node) => {
          const radius = nodeRadius(degree(node.id))
          return (
            <g
              key={node.id}
              data-node={node.id}
              className={`graph-node ${node.kind} enter`}
              role="link"
              tabIndex={0}
              aria-label={node.title}
              ref={(element) => {
                if (element) nodeEls.current.set(node.id, element)
                else nodeEls.current.delete(node.id)
              }}
              onPointerEnter={() => !drag.current && highlight(node.id)}
              onPointerLeave={() => !drag.current && highlight(null)}
              onFocus={() => highlight(node.id)}
              onBlur={() => highlight(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  open.current(node.id)
                }
              }}
            >
              <circle className="graph-halo" r={radius + 7} />
              <circle className="graph-dot" r={radius} />
              {radius >= 11 && (
                <text className="graph-initial" y={5} textAnchor="middle">
                  {initial(node.title)}
                </text>
              )}
              <text className="graph-name" y={radius + 20} textAnchor="middle">
                {node.title}
              </text>
            </g>
          )
        })}
      </g>
    </svg>
  )
}
