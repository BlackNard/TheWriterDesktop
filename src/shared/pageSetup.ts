export type PageSize = 'a4' | 'letter'

export const PAGE_SIZES: readonly PageSize[] = ['a4', 'letter']

export const DEFAULT_PAGE_SIZE: PageSize = 'a4'

export function isPageSize(value: unknown): value is PageSize {
  return typeof value === 'string' && (PAGE_SIZES as readonly string[]).includes(value)
}

export interface PageMetrics {
  size: PageSize
  widthPx: number
  heightPx: number
  marginPx: number
  contentWidthPx: number
  contentHeightPx: number
  widthTwips: number
  heightTwips: number
  marginTwips: number
  fontPx: 16
  linePx: 24
  indentPx: 24
  gapPx: 32
}

const MM: Record<PageSize, { width: number; height: number }> = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 }
}

const MARGIN_MM = 25.4

const px = (mm: number) => Math.round(((mm * 96) / 25.4) * 1e6) / 1e6
const twips = (mm: number) => Math.round((mm * 1440) / 25.4)

export function pageMetrics(size: PageSize): PageMetrics {
  const { width, height } = MM[size]
  return {
    size,
    widthPx: px(width),
    heightPx: px(height),
    marginPx: px(MARGIN_MM),
    contentWidthPx: px(width - 2 * MARGIN_MM),
    contentHeightPx: px(height - 2 * MARGIN_MM),
    widthTwips: twips(width),
    heightTwips: twips(height),
    marginTwips: twips(MARGIN_MM),
    fontPx: 16,
    linePx: 24,
    indentPx: 24,
    gapPx: 32
  }
}
