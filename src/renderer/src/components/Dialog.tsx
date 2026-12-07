import { useEffect, useId, useRef, type ReactNode } from 'react'

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

function isRadio(element: Element): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type === 'radio'
}

function tabStops(root: HTMLElement): HTMLElement[] {
  const enabled = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => !element.matches(':disabled')
  )
  return enabled.filter((element) => {
    if (!isRadio(element)) return true
    const group = enabled.filter(isRadio).filter((other) => other.name === element.name)
    return element === (group.find((other) => other.checked) ?? group[0])
  })
}

function moveFocus(root: HTMLElement, step: 1 | -1): void {
  const stops = tabStops(root)
  const current = stops.indexOf(document.activeElement as HTMLElement)
  const start = current === -1 && step === -1 ? 0 : current
  const next = stops[(start + step + stops.length) % stops.length]
  const target = next ?? root
  target.focus()
}

export function Dialog(props: {
  title: string
  onClose(): void
  variant?: 'drawer' | 'palette'
  describedBy?: string
  children: ReactNode
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const close = useRef(props.onClose)

  useEffect(() => {
    close.current = props.onClose
  })

  useEffect(() => {
    const root = dialog.current!
    const opener = document.activeElement
    const initial = root.querySelector<HTMLElement>('[data-autofocus]') ?? root
    initial.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      const open = document.querySelectorAll('[data-dialog]')
      if (open[open.length - 1] !== root) return
      if (event.key === 'Escape') {
        event.preventDefault()
        close.current()
      } else if (event.key === 'Tab') {
        event.preventDefault()
        moveFocus(root, event.shiftKey ? -1 : 1)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return (
    <div
      className={props.variant ? `overlay overlay-${props.variant}` : 'overlay'}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault()
      }}
    >
      <div
        className={props.variant ?? 'dialog'}
        data-dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={props.describedBy}
        tabIndex={-1}
        ref={dialog}
      >
        <h2 id={titleId} className={props.variant ? 'visually-hidden' : undefined}>
          {props.title}
        </h2>
        {props.children}
      </div>
    </div>
  )
}
