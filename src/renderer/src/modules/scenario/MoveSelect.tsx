import { useRef, useState } from 'react'

const OPENS_THE_LIST: readonly string[] = [' ', 'Tab']

export function MoveSelect(props: {
  label: string
  hint: string
  choices: { value: string; name: string }[]
  onPick(value: string): void
}) {
  const [browsed, setBrowsed] = useState('')
  const browsing = useRef(false)

  function pick(value: string) {
    setBrowsed('')
    props.onPick(value)
  }

  return (
    <select
      aria-label={props.label}
      value={browsed}
      onPointerDown={() => {
        browsing.current = false
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          if (!browsed) return
          event.preventDefault()
          pick(browsed)
          return
        }
        if (event.key === 'Escape') setBrowsed('')
        browsing.current = !event.altKey && !OPENS_THE_LIST.includes(event.key)
      }}
      onBlur={() => setBrowsed('')}
      onChange={(event) => {
        if (browsing.current) setBrowsed(event.target.value)
        else pick(event.target.value)
      }}
    >
      <option value="" disabled>
        {props.hint}
      </option>
      {props.choices.map((choice) => (
        <option key={choice.value} value={choice.value}>
          {choice.name}
        </option>
      ))}
    </select>
  )
}
