import { COLOURS } from '@shared/manuscript'
import type { SceneColour } from '@shared/types'
import { useTranslation } from 'react-i18next'

export function ColourSelect(props: {
  label: string
  value: SceneColour
  onChange(value: SceneColour): void
}) {
  const { t } = useTranslation()
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value as SceneColour)}
    >
      {COLOURS.map((value) => (
        <option key={value} value={value}>
          {t(`plan.colours.${value}`)}
        </option>
      ))}
    </select>
  )
}
