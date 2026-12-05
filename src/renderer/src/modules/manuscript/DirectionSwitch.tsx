import type { Direction } from '@shared/types'
import { useTranslation } from 'react-i18next'

const DIRECTIONS: { id: Direction; label: string; text: string }[] = [
  { id: 'ltr', label: 'editor.leftToRight', text: 'LTR' },
  { id: 'rtl', label: 'editor.rightToLeft', text: 'RTL' }
]

export function DirectionSwitch(props: { value: Direction; onChange(next: Direction): void }) {
  const { t } = useTranslation()
  return (
    <span className="format-group" role="group" aria-label={t('editor.direction')}>
      {DIRECTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-label={t(option.label)}
          title={t(option.label)}
          aria-pressed={props.value === option.id}
          onClick={() => props.onChange(option.id)}
        >
          {option.text}
        </button>
      ))}
    </span>
  )
}
