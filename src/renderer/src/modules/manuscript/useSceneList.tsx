import { childrenOf, stepPlace, unplacedOf } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { hasNotes } from './sceneNotes'

const ignore = () => undefined

export function scenesIn(items: ManuscriptItem[], parentId: string | null): ManuscriptItem[] {
  return parentId === null ? unplacedOf(items) : childrenOf(items, parentId)
}

export function useSceneList(parentId: string | null) {
  const { t } = useTranslation()
  const items = useManuscriptStore((state) => state.items) ?? []
  const create = useManuscriptStore((state) => state.create)
  const move = useManuscriptStore((state) => state.move)
  const remove = useManuscriptStore((state) => state.remove)
  const scenes = scenesIn(items, parentId)
  const [added, setAdded] = useState<string | null>(null)
  const settle = useCallback(() => setAdded(null), [])
  const [deleting, setDeleting] = useState<{ id: string; number: number } | null>(null)

  async function add() {
    const title = t('manuscript.defaultTitle.scene', { number: scenes.length + 1 })
    setAdded(await create({ typeKey: 'scene', parentId, title }))
  }

  return {
    items,
    scenes,
    added,
    settle,
    add: () => void add().catch(ignore),
    step(id: string, direction: 1 | -1) {
      const place = stepPlace(items, id, direction)
      if (place) void move(id, place).catch(ignore)
    },
    discard(scene: ManuscriptItem, number: number) {
      if (hasNotes(scene)) setDeleting({ id: scene.id, number })
      else void remove(scene.id).catch(ignore)
    },
    confirmation: deleting && (
      <ConfirmDialog
        title={t('scenes.deleteHeading', { number: deleting.number })}
        confirmLabel={t('scenes.deleteConfirm')}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          await remove(deleting.id)
          setDeleting(null)
        }}
      >
        <p>{t('scenes.deleteWarning')}</p>
      </ConfirmDialog>
    )
  }
}
