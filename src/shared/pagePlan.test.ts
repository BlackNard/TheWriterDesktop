import { describe, expect, it } from 'vitest'
import { planPages, type BlockBox } from './pagePlan'

const PAGE = 240
const LINE = 24

function flow(
  specs: { kind?: BlockBox['kind']; lines?: number; height?: number; margin?: number }[]
): BlockBox[] {
  let top = 0
  return specs.map((spec, index) => {
    const kind = spec.kind ?? 'text'
    const count = kind === 'pageBreak' ? 0 : (spec.lines ?? 1)
    const height = kind === 'pageBreak' ? 0 : (spec.height ?? count * LINE)
    const lines =
      kind === 'pageBreak' || kind === 'rule'
        ? []
        : Array.from({ length: count }, (_, line) => ({
            top: top + line * LINE,
            bottom: top + (line + 1) * LINE
          }))
    const block: BlockBox = {
      kind,
      path: [index],
      top,
      bottom: top + height,
      marginEnd: spec.margin ?? 0,
      lines
    }
    top += height + block.marginEnd
    return block
  })
}

const starts = (blocks: BlockBox[]) =>
  planPages(blocks, PAGE).starts.map(({ block, line }) => [block, line])

describe('planPages', () => {
  it('gives an empty chapter one empty page', () => {
    expect(planPages([], PAGE)).toEqual({ starts: [{ block: 0, line: 0, origin: 0 }], fills: [PAGE] })
  })

  it('fills exactly one page and starts the next with the eleventh line', () => {
    const ten = planPages(flow(Array.from({ length: 10 }, () => ({}))), PAGE)
    expect(ten.starts).toHaveLength(1)
    expect(ten.fills).toEqual([0])
    const eleven = planPages(flow(Array.from({ length: 11 }, () => ({}))), PAGE)
    expect(eleven.starts).toEqual([
      { block: 0, line: 0, origin: 0 },
      { block: 10, line: 0, origin: 240 }
    ])
    expect(eleven.fills).toEqual([0, 216])
  })

  it('splits a long paragraph between lines', () => {
    expect(starts(flow([{ lines: 15 }]))).toEqual([
      [0, 0],
      [0, 10]
    ])
  })

  it('keeps two lines at the top of the next page (widow control)', () => {
    expect(starts(flow([{ lines: 11 }]))).toEqual([
      [0, 0],
      [0, 9]
    ])
  })

  it('keeps two lines at the bottom of the page (orphan control)', () => {
    const blocks = flow([{ lines: 9 }, { lines: 4 }])
    expect(starts(blocks)).toEqual([
      [0, 0],
      [1, 0]
    ])
  })

  it('splits a paragraph when two lines fit below the others', () => {
    const blocks = flow([{ lines: 8 }, { lines: 5 }])
    expect(starts(blocks)).toEqual([
      [0, 0],
      [1, 2]
    ])
  })

  it('never leaves a heading as the last block of a page', () => {
    const blocks = flow([...Array.from({ length: 9 }, () => ({})), { kind: 'heading' }, { lines: 3 }])
    expect(starts(blocks)).toEqual([
      [0, 0],
      [9, 0]
    ])
  })

  it('keeps a heading on the page when the text after it starts there', () => {
    const blocks = flow([...Array.from({ length: 7 }, () => ({})), { kind: 'heading' }, { lines: 6 }])
    expect(starts(blocks)).toEqual([
      [0, 0],
      [8, 2]
    ])
  })

  it('ends the page at a page break and starts the next at the following block', () => {
    const blocks = flow([{}, {}, {}, { kind: 'pageBreak' }, {}])
    const plan = planPages(blocks, PAGE)
    expect(plan.starts.map(({ block, line }) => [block, line])).toEqual([
      [0, 0],
      [4, 0]
    ])
    expect(plan.fills[0]).toBe(PAGE - 72)
  })

  it('counts consecutive page breaks as empty pages', () => {
    const blocks = flow([{}, { kind: 'pageBreak' }, { kind: 'pageBreak' }, {}])
    expect(planPages(blocks, PAGE).starts.map(({ block }) => block)).toEqual([0, 2, 3])
  })

  it('does not start a page after a final page break', () => {
    expect(planPages(flow([{}, { kind: 'pageBreak' }]), PAGE).starts).toHaveLength(1)
  })

  it('gives a block taller than the page its own page and terminates', () => {
    const blocks = flow([{ lines: 2 }, { kind: 'rule', height: 300 }, { lines: 1 }])
    expect(starts(blocks)).toEqual([
      [0, 0],
      [1, 0],
      [2, 0]
    ])
  })

  it('does not count the space after the last block against the page', () => {
    const blocks = flow([{ lines: 10, margin: 12 }])
    expect(planPages(blocks, PAGE).starts).toHaveLength(1)
  })

  it('drops the space between blocks at the top of a page', () => {
    const blocks = flow([{ lines: 10, margin: 12 }, { lines: 1 }])
    expect(planPages(blocks, PAGE).starts[1]).toEqual({ block: 1, line: 0, origin: 252 })
  })

  it('leaves the empty space at the bottom of every page', () => {
    const blocks = flow([{ lines: 9 }, { lines: 4 }])
    expect(planPages(blocks, PAGE).fills).toEqual([24, 144])
  })

  it('keeps a long chapter terminating and ordered', () => {
    const plan = planPages(flow(Array.from({ length: 500 }, (_, i) => ({ lines: 1 + (i % 7) }))), PAGE)
    for (let k = 1; k < plan.starts.length; k += 1) {
      expect(plan.starts[k].origin).toBeGreaterThan(plan.starts[k - 1].origin)
    }
    expect(plan.fills.every((fill) => fill >= 0)).toBe(true)
    expect(plan.fills).toHaveLength(plan.starts.length)
  })
})
