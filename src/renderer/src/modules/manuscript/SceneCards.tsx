import { TEXT_LIMITS } from '@shared/manuscript'
import { childrenOf, stepPlace } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { pendingValue } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSavedField } from './useSavedField'

const ignore = () => undefined

interface Target {
  line: number
  caret: number
}

function Points({ scene, number, fresh }: { scene: ManuscriptItem; number: number; fresh: boolean }) {
  const { t } = useTranslation()
  const field = useSavedField(scene.id, 'synopsis', scene.synopsis)
  const lines = field.value.split('\n')
  const list = useRef<HTMLUListElement>(null)
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    if (fresh) setTarget({ line: 0, caret: 0 })
  }, [fresh])

  useEffect(() => {
    if (!target) return
    const input = list.current?.querySelectorAll('textarea')[target.line]
    input?.focus()
    input?.setSelectionRange(target.caret, target.caret)
    setTarget(null)
  }, [target])

  function change(next: string[]) {
    const value = next.join('\n')
    if (value.length <= TEXT_LIMITS.synopsis) field.onChange({ target: { value } })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    if (event.nativeEvent.isComposing) return
    const { selectionStart, selectionEnd, value } = event.currentTarget
    if (event.key === 'Enter') {
      event.preventDefault()
      const next = [...lines]
      next.splice(index, 1, value.slice(0, selectionStart), value.slice(selectionEnd))
      change(next)
      setTarget({ line: index + 1, caret: 0 })
    } else if (event.key === 'Backspace' && value === '' && lines.length > 1) {
      event.preventDefault()
      const next = lines.filter((_, line) => line !== index)
      const line = Math.max(0, index - 1)
      change(next)
      setTarget({ line, caret: next[line].length })
    }
  }

  return (
    <ul ref={list} className="scene-points">
      {lines.map((line, index) => (
        <li key={index}>
          <textarea
            rows={1}
            dir="auto"
            value={line}
            aria-label={t('scenes.point', { scene: number, number: index + 1 })}
            placeholder={t('scenes.hint')}
            onFocus={field.onFocus}
            onBlur={field.onBlur}
            onKeyDown={(event) => onKeyDown(event, index)}
            onChange={(event) => {
              const next = [...lines]
              next[index] = event.target.value
              change(next)
            }}
          />
        </li>
      ))}
    </ul>
  )
}

export function SceneCards({ chapter }: { chapter: ManuscriptItem }) {
  const { t } = useTranslation()
  const items = useManuscriptStore((state) => state.items) ?? []
  const create = useManuscriptStore((state) => state.create)
  const move = useManuscriptStore((state) => state.move)
  const remove = useManuscriptStore((state) => state.remove)
  const scenes = childrenOf(items, chapter.id)
  const [added, setAdded] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; number: number } | null>(null)

  async function add() {
    const title = t('manuscript.defaultTitle.scene', { number: scenes.length + 1 })
    setAdded(await create({ typeKey: 'scene', parentId: chapter.id, title }))
  }

  function step(id: string, direction: 1 | -1) {
    const place = stepPlace(items, id, direction)
    if (place) void move(id, place).catch(ignore)
  }

  return (
    <div className="scene-plan">
      {scenes.length === 0 && <p className="muted">{t('scenes.empty')}</p>}
      <ol className="scene-cards" aria-label={t('scenes.list', { name: chapter.title })}>
        {scenes.map((scene, index) => {
          const number = index + 1
          const control = (key: string, icon: string, disabled: boolean, onClick: () => void) => (
            <button
              type="button"
              className="quiet"
              aria-label={t(key, { number })}
              title={t(key, { number })}
              disabled={disabled}
              onClick={onClick}
            >
              <Icon name={icon} size={14} />
            </button>
          )
          return (
            <li key={scene.id} className="scene-card">
              <div className="scene-card-header">
                <span>{t('scenes.card', { number })}</span>
                <span>
                  {control('scenes.moveUp', 'arrow-up', index === 0, () => step(scene.id, -1))}
                  {control('scenes.moveDown', 'arrow-down', index === scenes.length - 1, () =>
                    step(scene.id, 1)
                  )}
                  {control('scenes.delete', 'trash-2', false, () => {
                    const notes = pendingValue<string>(`field:${scene.id}:synopsis`) ?? scene.synopsis
                    if (notes.trim()) setDeleting({ id: scene.id, number })
                    else void remove(scene.id).catch(ignore)
                  })}
                </span>
              </div>
              <Points scene={scene} number={number} fresh={added === scene.id} />
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={() => void add().catch(ignore)}>
        <Icon name="plus" size={16} />
        {t('scenes.add')}
      </button>
      {deleting && (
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
      )}
    </div>
  )
}
