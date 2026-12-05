import { stepPlace } from '@shared/outline'
import type { ManuscriptItem, NewManuscriptItem } from '@shared/types'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { arrivalOf } from '../../commands/arrival'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useManuscriptStore } from '../../state/manuscriptStore'
import type { CardKind } from './PlanCard'
import { hasNotes } from './planNotes'

const ignore = () => undefined

export function useCards(kind: CardKind, items: ManuscriptItem[]) {
  const { t } = useTranslation()
  const create = useManuscriptStore((state) => state.create)
  const move = useManuscriptStore((state) => state.move)
  const remove = useManuscriptStore((state) => state.remove)
  const arrived = arrivalOf(useLocation().state).card
  const [added, setAdded] = useState<string | null>(arrived?.fresh ? arrived.id : null)
  const [wanted, setWanted] = useState<string | null>(
    arrived && !arrived.fresh ? arrived.id : null
  )
  const [deleting, setDeleting] = useState<{ id: string; number: number } | null>(null)

  const settle = useCallback(() => {
    setAdded(null)
    setWanted(null)
  }, [])

  return {
    added,
    wanted,
    settle,
    want: setWanted,
    fresh: setAdded,
    add(input: NewManuscriptItem) {
      void create(input).then(setAdded, ignore)
    },
    step(id: string, direction: 1 | -1) {
      const place = stepPlace(items, id, direction)
      if (place) void move(id, place).catch(ignore)
    },
    discard(card: ManuscriptItem, number: number) {
      if (hasNotes(card)) setDeleting({ id: card.id, number })
      else void remove(card.id).catch(ignore)
    },
    confirmation: deleting && (
      <ConfirmDialog
        title={t(`${kind}.deleteHeading`, { number: deleting.number })}
        confirmLabel={t(`${kind}.deleteConfirm`)}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          await remove(deleting.id)
          setDeleting(null)
        }}
      >
        <p>{t(`${kind}.deleteWarning`)}</p>
      </ConfirmDialog>
    )
  }
}
