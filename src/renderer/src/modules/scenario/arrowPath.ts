export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export function arrowPath(from: Box, to: Box): string {
  const beside = to.x >= from.x + from.width || to.x + to.width <= from.x
  if (beside) {
    const after = to.x > from.x
    const start = from.x + (after ? from.width : 0)
    const end = to.x + (after ? 0 : to.width)
    const middle = (start + end) / 2
    const startY = from.y + from.height / 2
    const endY = to.y + to.height / 2
    return `M ${start} ${startY} C ${middle} ${startY} ${middle} ${endY} ${end} ${endY}`
  }
  const below = to.y > from.y
  const start = from.y + (below ? from.height : 0)
  const end = to.y + (below ? 0 : to.height)
  const middle = (start + end) / 2
  const startX = from.x + from.width / 2
  const endX = to.x + to.width / 2
  return `M ${startX} ${start} C ${startX} ${middle} ${endX} ${middle} ${endX} ${end}`
}
