import { useRef, type ReactNode } from 'react'
import { useRefocus } from './useRefocus'
import { useSingleFlight } from './useSingleFlight'

export function ActionButton(props: {
  action(): Promise<void>
  label?: string
  disabled?: boolean
  children: ReactNode
}) {
  const request = useSingleFlight()
  const button = useRef<HTMLButtonElement>(null)
  const refocus = useRefocus(request.busy, button)

  return (
    <button
      type="button"
      ref={button}
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled || request.busy}
      onClick={() => {
        refocus()
        void request.run(props.action)
      }}
    >
      {props.children}
    </button>
  )
}
