import type { ManuscriptItem } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { summary } from './planNotes'

export interface Found {
  card: ManuscriptItem
  where: string
}

export function SearchResults(props: { found: Found[]; onOpen(id: string): void }) {
  const { t } = useTranslation()
  return (
    <>
      {props.found.length === 0 && <p className="muted">{t('plan.noResults')}</p>}
      <ul className="plan-results" aria-label={t('plan.results')}>
        {props.found.map(({ card, where }) => (
          <li key={card.id}>
            <button type="button" data-colour={card.colour} onClick={() => props.onOpen(card.id)}>
              <span className="muted">{where}</span>
              <bdi>{summary(card)}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
