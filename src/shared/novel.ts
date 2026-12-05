export const NOVEL_LIMITS = {
  genre: 100,
  period: 100,
  summary: 2000,
  targetWords: 10_000_000,
  coverBytes: 10 * 1024 * 1024,
  name: 60,
  dailyGoal: 100_000
} as const

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

export function localDay(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dayNumber(day: string): number | null {
  const parts = DAY.exec(day)
  if (!parts) return null
  const [year, month, date] = parts.slice(1).map(Number)
  const time = Date.UTC(year, month - 1, date)
  return new Date(time).toISOString().startsWith(day) ? time / DAY_MS : null
}

export const isDay = (value: string): boolean => dayNumber(value) !== null

export function daysBetween(from: string, to: string): number {
  return (dayNumber(to) ?? 0) - (dayNumber(from) ?? 0)
}

export function streaks(days: readonly string[], today: string): { streak: number; best: number } {
  const numbers = [...new Set(days.map(dayNumber))]
    .filter((day): day is number => day !== null)
    .sort((first, second) => first - second)
  let best = 0
  let run = 0
  numbers.forEach((day, index) => {
    run = index > 0 && day - numbers[index - 1] === 1 ? run + 1 : 1
    best = Math.max(best, run)
  })
  const last = numbers.at(-1)
  const alive = last !== undefined && (dayNumber(today) ?? 0) - last <= 1
  return { streak: alive ? run : 0, best }
}

export function dailyPace(
  target: number,
  words: number,
  deadline: string,
  today: string
): number | null {
  if (!target || !isDay(deadline) || words >= target) return null
  const left = daysBetween(today, deadline) + 1
  return left > 0 ? Math.ceil((target - words) / left) : null
}
