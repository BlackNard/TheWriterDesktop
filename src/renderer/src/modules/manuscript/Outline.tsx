import { childrenOf, stepPlace, wordsWithin, type Place } from '@shared/outline'
import type { ManuscriptItem, ManuscriptType } from '@shared/types'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DetailsPanel } from './DetailsPanel'
import { Nodes, type View } from './Node'
import { useDrag } from './useDrag'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'

const VIEW_KEY = 'manuscript.view'
const VIEWS: { id: View; icon: string }[] = [
  { id: 'list', icon: 'list' },
  { id: 'cards', icon: 'layout-grid' }
]
const ignore = () => undefined

function storedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'list'
  } catch {
    return 'list'
  }
}

function rememberView(view: View): void {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    return
  }
}

export function Outline(props: {
  items: ManuscriptItem[]
  renderOpen?(item: ManuscriptItem): ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { items } = props
  const create = useManuscriptStore((state) => state.create)
  const move = useManuscriptStore((state) => state.move)
  const [view, setView] = useState<View>(storedView)
  const [selection, setSelection] = useState<{ id: string; fresh: boolean } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const refocus = useRef<string | null>(null)
  const tree = useRef<HTMLUListElement>(null)
  const selected = items.find((item) => item.id === selection?.id)

  useEffect(() => {
    const id = refocus.current
    if (!id) return
    refocus.current = null
    tree.current?.querySelector<HTMLElement>(`[data-node="${id}"] .node-title`)?.focus()
  }, [items])

  async function moveTo(id: string, place: Place) {
    await move(id, place)
    const now = useManuscriptStore.getState().items ?? []
    const moved = now.find((item) => item.id === id)
    if (!moved) return
    setAnnouncement(
      t('manuscript.moved', {
        name: moved.title,
        position: moved.position + 1,
        total: childrenOf(now, moved.parentId).length
      })
    )
  }

  const drag = useDrag(items, view, (id, place) => void moveTo(id, place).catch(ignore))

  async function add(typeKey: ManuscriptType, parentId: string | null) {
    const number = items.filter((item) => item.typeKey === typeKey).length + 1
    const title = t(`manuscript.defaultTitle.${typeKey}`, { number })
    const id = await create({ typeKey, parentId, title })
    setSelection({ id, fresh: true })
  }

  const addTop = (typeKey: ManuscriptType) => void add(typeKey, null).catch(ignore)
  const total = wordsWithin(items, null).toLocaleString(i18n.language)

  return (
    <div className="manuscript">
      <section className="module">
        <header className="screen-header">
          <h1>{t('module.manuscript.title')}</h1>
          <div className="toolbar">
            <span className="muted">{t('manuscript.words', { number: total })}</span>
            <div className="view-switch" role="radiogroup" aria-label={t('manuscript.view')}>
              {VIEWS.map(({ id, icon }) => (
                <label key={id} title={t(`manuscript.${id}`)}>
                  <input
                    type="radio"
                    name="manuscript-view"
                    className="visually-hidden"
                    checked={view === id}
                    onChange={() => {
                      setView(id)
                      rememberView(id)
                    }}
                  />
                  <Icon name={icon} size={16} />
                  <span className="visually-hidden">{t(`manuscript.${id}`)}</span>
                </label>
              ))}
            </div>
            <button type="button" onClick={() => addTop('part')}>
              {t('manuscript.newPart')}
            </button>
            <button type="button" className="primary" onClick={() => addTop('chapter')}>
              {t('manuscript.newChapter')}
            </button>
          </div>
        </header>
        {items.length === 0 && <p className="muted">{t('manuscript.empty')}</p>}
        <ul ref={tree} className={`outline outline-${view}`} aria-label={t('manuscript.outline')}>
          <Nodes
            parentId={null}
            actions={{
              items,
              view,
              selectedId: selected?.id ?? null,
              mark: drag.mark,
              select: (id) => setSelection({ id, fresh: false }),
              addChild: (parent, typeKey) => void add(typeKey, parent.id).catch(ignore),
              step: (id, step) => {
                const place = stepPlace(items, id, step)
                if (!place) return
                refocus.current = id
                void moveTo(id, place).catch(ignore)
              },
              dragStart: drag.dragStart,
              dragOver: drag.dragOver,
              drop: drag.drop,
              dragEnd: drag.dragEnd,
              renderOpen: props.renderOpen ?? (() => null)
            }}
          />
        </ul>
        <p role="status" className="visually-hidden">
          {announcement}
        </p>
      </section>
      {selected && (
        <DetailsPanel
          key={selected.id}
          item={selected}
          items={items}
          focusTitle={selection?.fresh ?? false}
          onMove={(id, place) => void moveTo(id, place).catch(ignore)}
          onClose={() => setSelection(null)}
        />
      )}
    </div>
  )
}
