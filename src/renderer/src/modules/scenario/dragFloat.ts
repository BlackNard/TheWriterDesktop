const TALLEST_GRIP = 320
const SCROLL_EDGE = 90
const SCROLL_PER_MS = 1
const LONGEST_FRAME = 100

export interface Float {
  follow(x: number, y: number): void
  remove(): void
}

function copyOf(source: HTMLElement): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement
  for (const element of [copy, ...copy.querySelectorAll('*')]) {
    for (const name of ['id', 'name', 'data-card', 'data-head', 'data-tail', 'data-label']) {
      element.removeAttribute(name)
    }
  }
  const chosen = source.querySelectorAll('select')
  copy.querySelectorAll('select').forEach((select, index) => {
    select.value = chosen[index].value
  })
  return copy
}

export function createFloat(source: HTMLElement, x: number, y: number): Float {
  const box = source.getBoundingClientRect()
  const holder = document.createElement('div')
  holder.className = 'drag-float'
  holder.setAttribute('aria-hidden', 'true')
  holder.inert = true
  holder.append(copyOf(source))
  holder.style.width = `${box.width}px`
  const across = x - box.left
  const down = Math.min(y - box.top, TALLEST_GRIP)
  holder.style.transformOrigin = `${across}px ${down}px`
  document.body.append(holder)
  document.body.classList.add('carrying')
  return {
    follow(nextX, nextY) {
      holder.style.left = `${nextX - across}px`
      holder.style.top = `${nextY - down}px`
    },
    remove() {
      holder.remove()
      document.body.classList.remove('carrying')
    }
  }
}

export function scrollerOf(element: Element): Element | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) {
      return at
    }
  }
  return document.scrollingElement
}

export function scrollNearEdge(scroller: Element, y: number, elapsed: number): boolean {
  const whole = scroller === document.scrollingElement
  const box = whole ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
  const top = Math.max(box.top, 0)
  const bottom = Math.min(box.bottom, window.innerHeight)
  let direction = 0
  if (y < top + SCROLL_EDGE) direction = -1
  else if (y > bottom - SCROLL_EDGE) direction = 1
  const step = direction * Math.min(elapsed, LONGEST_FRAME) * SCROLL_PER_MS
  if (!step) return false
  const before = scroller.scrollTop
  scroller.scrollTop = before + step
  return scroller.scrollTop !== before
}
