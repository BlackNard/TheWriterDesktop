import { act, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForceGraph, type GraphControls, type GraphEdge, type GraphNode } from './ForceGraph'

const nodes: GraphNode[] = [
  { id: 'a', title: 'Ada', kind: 'character' },
  { id: 'b', title: 'Bram', kind: 'character' },
  { id: 'c', title: 'Cove', kind: 'location' }
]
const edges: GraphEdge[] = [{ key: 'ab', source: 'a', target: 'b', label: 'ally', relation: true }]

let frames: FrameRequestCallback[] = []
const zoomOf = (element: Element) => Number(/scale\(([\d.e-]+)\)/.exec(element.getAttribute('transform') ?? '')?.[1])

const runFrames = (count: number) => {
  for (let step = 0; step < count; step += 1) {
    const batch = frames
    frames = []
    act(() => batch.forEach((callback) => callback(0)))
  }
}

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const show = (list = nodes, links = edges, onOpen = vi.fn(), controls?: React.Ref<GraphControls>) =>
  render(<ForceGraph nodes={list} edges={links} label="Graph" controls={controls} onOpen={onOpen} />)

describe('force graph', () => {
  it('moves nodes frame by frame without re-rendering React', () => {
    show()
    const node = screen.getByRole('link', { name: 'Ada' })
    runFrames(2)
    const first = node.getAttribute('transform')
    runFrames(30)
    expect(node.getAttribute('transform')).not.toBe(first)
  })

  it('sizes nodes by their connections', () => {
    show()
    const radius = (name: string) => Number(screen.getByRole('link', { name }).querySelector('circle.graph-dot')!.getAttribute('r'))
    expect(radius('Ada')).toBeGreaterThan(radius('Cove'))
  })

  it('highlights the hovered node and its links and fades the rest', () => {
    show()
    const canvas = screen.getByRole('group', { name: 'Graph' })
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'Ada' }))
    expect(canvas).toHaveAttribute('data-hover', 'true')
    expect(screen.getByRole('link', { name: 'Ada' })).toHaveClass('near')
    expect(screen.getByRole('link', { name: 'Bram' })).toHaveClass('near')
    expect(screen.getByRole('link', { name: 'Cove' })).not.toHaveClass('near')
    fireEvent.pointerLeave(screen.getByRole('link', { name: 'Ada' }))
    expect(canvas).not.toHaveAttribute('data-hover')
  })

  it('opens a node on a click but not after a drag', () => {
    const onOpen = vi.fn()
    show(nodes, edges, onOpen)
    const node = screen.getByRole('link', { name: 'Ada' })
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, button: 0 })
    fireEvent.pointerUp(node, { clientX: 11, clientY: 10 })
    expect(onOpen).toHaveBeenCalledWith('a')
    onOpen.mockClear()
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, button: 0 })
    fireEvent.pointerMove(node, { clientX: 80, clientY: 40 })
    fireEvent.pointerUp(node, { clientX: 80, clientY: 40 })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('follows the pointer with a spring while dragging', () => {
    show()
    runFrames(80)
    const node = screen.getByRole('link', { name: 'Ada' })
    const before = node.getAttribute('transform')
    fireEvent.pointerDown(node, { clientX: 400, clientY: 260, button: 0 })
    fireEvent.pointerMove(node, { clientX: 700, clientY: 260 })
    runFrames(40)
    expect(node.getAttribute('transform')).not.toBe(before)
  })

  it('zooms smoothly with the controls and the wheel', () => {
    const controls = createRef<GraphControls>()
    show(nodes, edges, vi.fn(), controls)
    const canvas = screen.getByRole('group', { name: 'Graph' })
    runFrames(5)
    const world = canvas.querySelector('g')!
    const base = world.getAttribute('transform')
    act(() => controls.current!.zoomBy(2))
    runFrames(1)
    const mid = world.getAttribute('transform')
    expect(mid).not.toBe(base)
    runFrames(60)
    expect(zoomOf(world)).toBeCloseTo(2, 2)
    fireEvent.wheel(canvas, { deltaY: -200, clientX: 400, clientY: 260 })
    runFrames(60)
    expect(zoomOf(world)).toBeGreaterThan(2.2)
    act(() => controls.current!.reset())
    runFrames(80)
    expect(zoomOf(world)).toBeCloseTo(1, 2)
  })

  it('fades labels in as the view zooms in', () => {
    const controls = createRef<GraphControls>()
    show(nodes, edges, vi.fn(), controls)
    const label = screen.getByRole('link', { name: 'Ada' }).querySelector('.graph-name')!
    act(() => controls.current!.zoomBy(0.4))
    runFrames(60)
    expect(Number(label.getAttribute('opacity'))).toBeLessThan(0.5)
    act(() => controls.current!.reset())
    runFrames(80)
    expect(Number(label.getAttribute('opacity'))).toBeGreaterThan(0.99)
  })

  it('keeps removed nodes for a fade out and animates new ones in', () => {
    const { rerender } = show()
    runFrames(4)
    rerender(
      <ForceGraph nodes={nodes.slice(0, 2)} edges={edges} label="Graph" onOpen={vi.fn()} />
    )
    expect(screen.getByRole('link', { name: 'Cove' })).toBeInTheDocument()
    runFrames(3)
    expect(screen.getByRole('link', { name: 'Cove' })).toHaveClass('leave')
  })

  it('shows a node again when it returns during its fade out', () => {
    const { rerender } = show()
    runFrames(4)
    rerender(<ForceGraph nodes={nodes.slice(0, 2)} edges={edges} label="Graph" onOpen={vi.fn()} />)
    runFrames(3)
    expect(screen.getByRole('link', { name: 'Cove' })).toHaveClass('leave')
    rerender(<ForceGraph nodes={nodes} edges={edges} label="Graph" onOpen={vi.fn()} />)
    runFrames(3)
    expect(screen.getByRole('link', { name: 'Cove' })).not.toHaveClass('leave')
  })

  it('does not open a node when the gesture is cancelled', () => {
    const onOpen = vi.fn()
    show(nodes, edges, onOpen)
    const node = screen.getByRole('link', { name: 'Ada' })
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, button: 0 })
    fireEvent.pointerCancel(node)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('gives every node a round halo for highlighting', () => {
    show()
    for (const node of screen.getAllByRole('link')) {
      expect(node.querySelector('circle.graph-halo')).not.toBeNull()
      expect(node.querySelector('rect')).toBeNull()
    }
  })

  it('never writes inline style attributes', () => {
    show()
    runFrames(10)
    expect(document.querySelector('.graph-canvas [style]')).toBeNull()
  })

  it('skips the animation when reduced motion is asked for', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    }))
    const controls = createRef<GraphControls>()
    show(nodes, edges, vi.fn(), controls)
    act(() => controls.current!.zoomBy(2))
    runFrames(1)
    expect(zoomOf(screen.getByRole('group', { name: 'Graph' }).querySelector('g')!)).toBe(2)
  })
})
