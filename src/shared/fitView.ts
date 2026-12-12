const MARGIN = 70

export function fitView(
  points: readonly { x: number; y: number }[],
  width: number,
  height: number,
  least: number,
  most: number
): { x: number; y: number; k: number } {
  if (points.length === 0) return { x: 0, y: 0, k: 1 }
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  const scale = Math.min(width / (right - left + MARGIN * 2), height / (bottom - top + MARGIN * 2))
  const k = Math.min(most, Math.max(least, scale))
  return { x: (-(left + right) / 2) * k, y: (-(top + bottom) / 2) * k, k }
}
