import type { DocNode } from './types'
import { ValidationError } from './validation'

export interface BreakAddress {
  path: number[]
  offset: number
}

const MAX_BREAKS = 10_000
const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock'])
const CONTAINERS = new Set(['bulletList', 'orderedList', 'listItem', 'blockquote'])

export type Split = 'head' | 'tail' | 'both'

export function inlineSize(node: DocNode): number {
  if (node.type === 'text') return (node.text ?? '').length
  return 1
}

export function textblockSize(node: DocNode): number {
  return (node.content ?? []).reduce((total, child) => total + inlineSize(child), 0)
}

function resolve(body: DocNode, path: number[]): DocNode | null {
  let node: DocNode = body
  for (const index of path) {
    if (!(node === body || CONTAINERS.has(node.type))) return null
    const child = node.content?.[index]
    if (!child) return null
    node = child
  }
  return node
}

function isAddressShape(value: unknown): value is BreakAddress {
  if (typeof value !== 'object' || value === null) return false
  const { path, offset } = value as Record<string, unknown>
  return (
    Array.isArray(path) &&
    path.length > 0 &&
    path.length <= 64 &&
    path.every((index) => Number.isInteger(index) && index >= 0) &&
    Number.isInteger(offset) &&
    (offset as number) >= -1
  )
}

export function isValidAddress(body: DocNode, address: BreakAddress): boolean {
  if (!isAddressShape(address) || address.offset === 0) return false
  const node = resolve(body, address.path)
  if (!node || node.type === 'text') return false
  if (address.offset === -1) return true
  return TEXTBLOCKS.has(node.type) && address.offset < textblockSize(node)
}

export function compareAddresses(first: BreakAddress, second: BreakAddress): number {
  const shared = Math.min(first.path.length, second.path.length)
  for (let index = 0; index < shared; index += 1) {
    if (first.path[index] !== second.path[index]) return first.path[index] - second.path[index]
  }
  if (first.path.length !== second.path.length) return first.path.length - second.path.length
  return first.offset - second.offset
}

export function validBreaks(body: DocNode | null, value: unknown): BreakAddress[] {
  const refuse = (): never => {
    throw new ValidationError('Unknown page break')
  }
  if (!Array.isArray(value) || value.length > MAX_BREAKS) return refuse()
  if (value.length === 0) return []
  if (!body) return refuse()
  const breaks: BreakAddress[] = []
  for (const entry of value) {
    if (!isAddressShape(entry) || !isValidAddress(body, entry)) return refuse()
    const address = { path: [...entry.path], offset: entry.offset }
    const last = breaks[breaks.length - 1]
    if (last && compareAddresses(last, address) >= 0) return refuse()
    breaks.push(address)
  }
  return breaks
}

function joined(existing: unknown, side: 'head' | 'tail'): Split {
  const has = (flag: string) => existing === flag || existing === 'both'
  const head = side === 'head' || has('head')
  const tail = side === 'tail' || has('tail')
  return head && tail ? 'both' : head ? 'head' : 'tail'
}

function withSplit(node: DocNode, content: DocNode[], side: 'head' | 'tail'): DocNode {
  return {
    ...node,
    attrs: { ...node.attrs, split: joined(node.attrs?.split, side) },
    content
  }
}

function cutInline(children: DocNode[], offset: number): [DocNode[], DocNode[]] {
  const head: DocNode[] = []
  const tail: DocNode[] = []
  let seen = 0
  for (const child of children) {
    const size = inlineSize(child)
    if (seen + size <= offset) {
      head.push(child)
    } else if (seen >= offset) {
      tail.push(child)
    } else {
      const text = child.text ?? ''
      const at = offset - seen
      head.push({ ...child, text: text.slice(0, at) })
      tail.push({ ...child, text: text.slice(at) })
    }
    seen += size
  }
  return [head, tail]
}

function cut(node: DocNode, address: BreakAddress, depth: number): [DocNode | null, DocNode | null] {
  if (depth === address.path.length) {
    if (address.offset === -1) return [null, node]
    const [head, tail] = cutInline(node.content ?? [], address.offset)
    return [withSplit(node, head, 'head'), withSplit(node, tail, 'tail')]
  }
  const index = address.path[depth]
  const children = node.content ?? []
  const [head, tail] = cut(children[index], address, depth + 1)
  const before = children.slice(0, index)
  const after = children.slice(index + 1)
  const headChildren = head ? [...before, head] : before
  const tailChildren = tail ? [tail, ...after] : after
  const headNode = headChildren.length > 0 ? { ...node, content: headChildren } : null
  let tailNode: DocNode | null = null
  if (tailChildren.length > 0) {
    tailNode = { ...node, content: tailChildren }
    if (node.type === 'orderedList') {
      const start = Number(node.attrs?.start ?? 1)
      tailNode.attrs = { ...node.attrs, start: start + headChildren.length - (head && tail ? 1 : 0) }
    }
    if (node.type === 'listItem' && head && tail) {
      tailNode.attrs = { ...node.attrs, split: 'tail' }
    }
  }
  return [headNode, tailNode]
}

export function splitPages(body: DocNode | null, breaks: BreakAddress[]): DocNode[][] {
  let blocks = body?.content ?? []
  const tails: DocNode[][] = []
  for (let index = breaks.length - 1; index >= 0; index -= 1) {
    const address = breaks[index]
    const at = address.path[0]
    const [head, tail] = cut(blocks[at], address, 1)
    tails.unshift([...(tail ? [tail] : []), ...blocks.slice(at + 1)])
    blocks = [...blocks.slice(0, at), ...(head ? [head] : [])]
  }
  return [blocks, ...tails]
}
