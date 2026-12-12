import { planPages, type BlockBox, type LineBox } from '@shared/pagePlan'
import type { BreakAddress } from '@shared/pageAddress'
import type { PageMetrics } from '@shared/pageSetup'
import type { Direction } from '@shared/types'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { serializeBlock, serializerFor } from './serialize'

export interface PageBreakPosition {
  address: BreakAddress
  pos: number
  fill: number
}

export interface PageLayout {
  count: number
  breaks: PageBreakPosition[]
  lastFill: number
}

interface Segment {
  inner: number[]
  element: HTMLElement
  first: number
  count: number
}

interface Measured {
  height: number
  marginEnd: number
  kind: BlockBox['kind']
  lines: LineBox[]
  segments: Segment[]
}

const TEXTBLOCKS = 'p, h1, h2, h3, pre'
const FONT_FACES = [
  '400 16px Page',
  '700 16px Page',
  'italic 400 16px Page',
  'italic 700 16px Page'
]
const SAMPLE = 'Aa'
const ARABIC_SAMPLE = 'اب'

export function positionOf(doc: ProseMirrorNode, address: BreakAddress): number {
  let node = doc
  let pos = 0
  for (let depth = 0; depth < address.path.length; depth += 1) {
    const index = address.path[depth]
    for (let child = 0; child < index; child += 1) pos += node.child(child).nodeSize
    if (depth < address.path.length - 1) {
      pos += 1
      node = node.child(index)
    } else {
      return address.offset === -1 ? pos : pos + 1 + address.offset
    }
  }
  return pos
}

function lineHeightOf(element: Element): number {
  const value = parseFloat(getComputedStyle(element).lineHeight)
  return Number.isFinite(value) && value > 0 ? value : 24
}

function leafRects(element: HTMLElement): { top: number; bottom: number }[] {
  const rects: { top: number; bottom: number }[] = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const range = document.createRange()
  if (typeof range.getClientRects !== 'function') return rects
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!(node as Text).data) continue
      range.selectNodeContents(node)
    } else if ((node as Element).tagName === 'BR') {
      range.selectNode(node)
    } else {
      continue
    }
    for (const rect of range.getClientRects()) {
      if (rect.height > 0) rects.push({ top: rect.top, bottom: rect.bottom })
    }
  }
  return rects
}

function groupLines(element: HTMLElement): { top: number; center: number }[] {
  const pitch = lineHeightOf(element)
  const rects = leafRects(element).sort((a, b) => a.top + a.bottom - (b.top + b.bottom))
  const groups: { top: number; center: number }[] = []
  for (const rect of rects) {
    const center = (rect.top + rect.bottom) / 2
    const last = groups[groups.length - 1]
    if (last && center - last.center < pitch / 2) {
      last.top = Math.min(last.top, rect.top)
    } else {
      groups.push({ top: rect.top, center })
    }
  }
  return groups
}

function isTrailing(br: HTMLBRElement): boolean {
  if (br !== br.parentNode?.lastChild) return false
  const before = br.previousSibling
  return before === null || before.nodeName === 'BR'
}

function leaves(element: HTMLElement): (Text | HTMLBRElement)[] {
  const found: (Text | HTMLBRElement)[] = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node as Text).data.length > 0) found.push(node as Text)
    } else if ((node as Element).tagName === 'BR' && !isTrailing(node as HTMLBRElement)) {
      found.push(node as HTMLBRElement)
    }
  }
  return found
}

function centerOfOffset(parts: (Text | HTMLBRElement)[], offset: number): number | null {
  let seen = 0
  for (const part of parts) {
    const size = part instanceof Text ? part.data.length : 1
    if (offset < seen + size) {
      const range = document.createRange()
      if (part instanceof Text) {
        range.setStart(part, offset - seen)
        range.setEnd(part, offset - seen + 1)
      } else {
        range.selectNode(part)
      }
      for (const rect of range.getClientRects()) {
        if (rect.height > 0) return (rect.top + rect.bottom) / 2
      }
      const box = range.getBoundingClientRect()
      return box.height > 0 ? (box.top + box.bottom) / 2 : null
    }
    seen += size
  }
  return null
}

function lineOfCenter(groups: { center: number }[], center: number): number {
  let best = 0
  for (let index = 1; index < groups.length; index += 1) {
    if (Math.abs(groups[index].center - center) < Math.abs(groups[best].center - center))
      best = index
  }
  return best
}

function indexAmongElements(element: Element): number {
  let index = 0
  for (
    let sibling = element.previousElementSibling;
    sibling;
    sibling = sibling.previousElementSibling
  ) {
    index += 1
  }
  return index
}

function innerPath(block: HTMLElement, element: HTMLElement): number[] {
  const path: number[] = []
  for (let node: HTMLElement | null = element; node && node !== block; node = node.parentElement) {
    path.unshift(indexAmongElements(node))
  }
  return path
}

export class PageMirror {
  private readonly root: HTMLElement
  private readonly title: HTMLElement
  private readonly serializer
  private blocks: HTMLElement[] = []
  private nodes: ProseMirrorNode[] = []
  private readonly cache = new WeakMap<HTMLElement, Measured>()
  private fontsReady: Promise<void> | null = null

  constructor(
    schema: Schema,
    private readonly metrics: PageMetrics,
    direction: Direction,
    title: string
  ) {
    this.serializer = serializerFor(schema)
    this.root = document.createElement('div')
    this.root.className = 'ProseMirror page-text page-mirror'
    this.root.setAttribute('dir', direction)
    this.root.setAttribute('aria-hidden', 'true')
    this.root.style.setProperty('--page-content-width', `${metrics.contentWidthPx}px`)
    this.title = document.createElement('div')
    this.title.className = 'page-chapter-title'
    this.title.textContent = title
    this.title.hidden = title === ''
    this.root.appendChild(this.title)
    document.body.appendChild(this.root)
  }

  get element(): HTMLElement {
    return this.root
  }

  setTitle(title: string): void {
    if (this.title.textContent === title) return
    this.title.textContent = title
    this.title.hidden = title === ''
  }

  destroy(): void {
    this.root.remove()
    this.blocks = []
    this.nodes = []
  }

  private ready(): Promise<void> {
    if (!this.fontsReady) {
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
      this.fontsReady = fonts
        ? Promise.all([
            ...FONT_FACES.map((face) => fonts.load(face, SAMPLE)),
            fonts.load('400 16px Page', ARABIC_SAMPLE),
            fonts.load('700 16px Page', ARABIC_SAMPLE)
          ]).then(
            () => undefined,
            () => undefined
          )
        : Promise.resolve()
    }
    return this.fontsReady
  }

  private sync(doc: ProseMirrorNode): void {
    const next: ProseMirrorNode[] = []
    doc.forEach((node) => next.push(node))
    const previous = this.nodes
    let prefix = 0
    while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) {
      prefix += 1
    }
    let suffix = 0
    while (
      suffix < previous.length - prefix &&
      suffix < next.length - prefix &&
      previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
    ) {
      suffix += 1
    }
    const kept = this.blocks.slice(0, prefix)
    const tail = this.blocks.slice(this.blocks.length - suffix)
    const middle = next
      .slice(prefix, next.length - suffix)
      .map((node) => serializeBlock(this.serializer, node))
    for (const element of this.blocks.slice(prefix, this.blocks.length - suffix)) element.remove()
    const anchor = tail[0] ?? null
    for (const element of middle) this.root.insertBefore(element, anchor)
    this.blocks = [...kept, ...middle, ...tail]
    this.nodes = next
  }

  private measure(element: HTMLElement, top: number): Measured {
    const cached = this.cache.get(element)
    if (cached) return cached
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const margin = parseFloat(style.marginBlockEnd) || 0
    const isBreak = element.hasAttribute('data-page-break')
    const isRule = element.tagName === 'HR'
    const kind: BlockBox['kind'] = isBreak
      ? 'pageBreak'
      : isRule
        ? 'rule'
        : /^H[1-3]$/.test(element.tagName)
          ? 'heading'
          : 'text'
    const lines: LineBox[] = []
    const segments: Segment[] = []
    if (kind === 'text' || kind === 'heading') {
      const textblocks = element.matches(TEXTBLOCKS)
        ? [element]
        : [...element.querySelectorAll<HTMLElement>(TEXTBLOCKS)]
      for (const textblock of textblocks) {
        const box = textblock.getBoundingClientRect()
        const groups = groupLines(textblock)
        const first = lines.length
        if (groups.length === 0) {
          lines.push({ top: box.top - top, bottom: box.bottom - top })
        } else {
          const lead = groups[0].top - box.top
          groups.forEach((group, index) => {
            const lineTop = group.top - lead
            const lineBottom = index + 1 < groups.length ? groups[index + 1].top - lead : box.bottom
            lines.push({ top: lineTop - top, bottom: lineBottom - top })
          })
        }
        segments.push({
          inner: innerPath(element, textblock),
          element: textblock,
          first,
          count: lines.length - first
        })
      }
    }
    const measured: Measured = {
      height: rect.height,
      marginEnd: margin,
      kind,
      lines,
      segments
    }
    this.cache.set(element, measured)
    return measured
  }

  async layout(doc: ProseMirrorNode): Promise<PageLayout> {
    await this.ready()
    this.sync(doc)
    const rootTop = this.root.getBoundingClientRect().top
    const boxes: BlockBox[] = []
    const measures: Measured[] = []
    const titleRect = this.title.getBoundingClientRect()
    const titleMargin = this.title.hidden
      ? 0
      : parseFloat(getComputedStyle(this.title).marginBlockEnd) || 0
    boxes.push({
      kind: 'title',
      path: [],
      top: titleRect.top - rootTop,
      bottom: titleRect.bottom - rootTop,
      marginEnd: titleMargin,
      lines: []
    })
    measures.push({
      height: 0,
      marginEnd: 0,
      kind: 'title',
      lines: [],
      segments: []
    })
    this.blocks.forEach((element, index) => {
      const top = element.getBoundingClientRect().top
      const measured = this.cache.get(element) ?? this.measure(element, top)
      const base = top - rootTop
      measures.push(measured)
      boxes.push({
        kind: measured.kind,
        path: [index],
        top: base,
        bottom: base + measured.height,
        marginEnd: measured.marginEnd,
        lines: measured.lines.map((line) => ({
          top: base + line.top,
          bottom: base + line.bottom
        }))
      })
    })
    const plan = planPages(boxes, this.metrics.contentHeightPx)
    const breaks: PageBreakPosition[] = []
    plan.starts.slice(1).forEach((start, index) => {
      const block = start.block - 1
      const measured = measures[start.block]
      let address: BreakAddress = { path: [block], offset: -1 }
      if (start.line > 0) {
        const segment = measured.segments.find(
          (candidate) =>
            start.line >= candidate.first && start.line < candidate.first + candidate.count
        )
        if (segment) {
          const within = start.line - segment.first
          const path = [block, ...segment.inner]
          address =
            within === 0
              ? { path, offset: -1 }
              : { path, offset: this.offsetOfLine(segment, within) }
        }
      }
      breaks.push({
        address,
        pos: positionOf(doc, address),
        fill: plan.fills[index]
      })
    })
    return {
      count: plan.starts.length,
      breaks,
      lastFill: plan.fills[plan.fills.length - 1]
    }
  }

  private offsetOfLine(segment: Segment, line: number): number {
    const parts = leaves(segment.element)
    const size = parts.reduce(
      (total, part) => total + (part instanceof Text ? part.data.length : 1),
      0
    )
    const groups = groupLines(segment.element)
    let low = 1
    let high = Math.max(1, size - 1)
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      const center = centerOfOffset(parts, middle)
      if (center !== null && lineOfCenter(groups, center) >= line) high = middle
      else low = middle + 1
    }
    return Math.min(low, Math.max(1, size - 1))
  }
}
