export interface LineBox {
  top: number
  bottom: number
}

export interface BlockBox {
  kind: 'text' | 'heading' | 'rule' | 'pageBreak' | 'title'
  path: number[]
  top: number
  bottom: number
  marginEnd: number
  lines: LineBox[]
}

export interface PageStart {
  block: number
  line: number
  origin: number
}

export interface PagePlan {
  starts: PageStart[]
  fills: number[]
}

const EPSILON = 0.01
const LEAVE_LINES = 2

function linesOf(block: BlockBox): LineBox[] {
  return block.lines.length > 0 ? block.lines : [{ top: block.top, bottom: block.bottom }]
}

export function planPages(blocks: BlockBox[], contentHeight: number): PagePlan {
  if (blocks.length === 0) {
    return { starts: [{ block: 0, line: 0, origin: 0 }], fills: [contentHeight] }
  }
  const starts: PageStart[] = [{ block: 0, line: 0, origin: blocks[0].top }]
  let origin = blocks[0].top
  let pageBlock = 0
  let pageLine = 0

  const fits = (bottom: number) => bottom - origin <= contentHeight + EPSILON
  const startPage = (block: number, line: number, at: number) => {
    starts.push({ block, line, origin: at })
    origin = at
    pageBlock = block
    pageLine = line
  }
  const startOf = (block: number, line: number) =>
    line === 0 ? blocks[block].top : linesOf(blocks[block])[line].top

  const keepWithNextFits = (index: number): boolean => {
    let next = index + 1
    while (next < blocks.length && blocks[next].kind === 'heading') next += 1
    if (next >= blocks.length || blocks[next].kind === 'pageBreak') return true
    const lines = linesOf(blocks[next])
    const needed = Math.min(LEAVE_LINES, lines.length)
    return fits(lines[needed - 1].bottom)
  }

  let i = 0
  let j = 0
  while (i < blocks.length) {
    const block = blocks[i]
    if (block.kind === 'pageBreak') {
      if (i + 1 < blocks.length) startPage(i + 1, 0, blocks[i + 1].top)
      i += 1
      j = 0
      continue
    }
    const lines = linesOf(block)
    const count = lines.length
    const atPageStart = i === pageBlock && j === pageLine
    let fitting = j
    while (fitting < count && fits(lines[fitting].bottom)) fitting += 1

    if (fitting === count) {
      if (block.kind === 'heading' && j === 0 && !atPageStart && !keepWithNextFits(i)) {
        startPage(i, 0, block.top)
        continue
      }
      i += 1
      j = 0
      continue
    }
    if (fitting === j) {
      if (atPageStart) {
        j += 1
        if (j === count) {
          i += 1
          j = 0
        }
      } else {
        startPage(i, j, startOf(i, j))
      }
      continue
    }
    const splitAt = count - fitting < LEAVE_LINES ? count - LEAVE_LINES : fitting
    if (splitAt - j >= LEAVE_LINES && splitAt > j) {
      startPage(i, splitAt, lines[splitAt].top)
    } else if (!atPageStart) {
      startPage(i, j, startOf(i, j))
    } else {
      startPage(i, fitting, lines[fitting].top)
    }
  }

  const fills = starts.map((start, index) => {
    if (index + 1 < starts.length) {
      return Math.max(0, start.origin + contentHeight - starts[index + 1].origin)
    }
    const last = blocks[blocks.length - 1]
    return Math.max(0, start.origin + contentHeight - last.bottom)
  })
  return { starts, fills }
}
