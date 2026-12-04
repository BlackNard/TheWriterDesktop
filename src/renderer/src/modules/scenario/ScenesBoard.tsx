import { READINESS } from '@shared/manuscript'
import { childrenOf, groupsOf, sequenceOf, stepPlace } from '@shared/outline'
import type { ManuscriptItem, SceneReadiness } from '@shared/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { LabelSection } from './LabelSection'
import { MoveSelect } from './MoveSelect'
import { IconButton, PlanCard } from './PlanCard'
import { matches } from './planNotes'
import { SearchResults } from './SearchResults'
import { useCards } from './useCards'
import { usePlanDrag } from './usePlanDrag'

const FREE = 'free'
const ignore = () => undefined

export function ScenesBoard({ items }: { items: ManuscriptItem[] }) {
  const { t } = useTranslation()
  const move = useManuscriptStore((state) => state.move)
  const groupScenes = useManuscriptStore((state) => state.groupScenes)
  const ungroup = useManuscriptStore((state) => state.ungroup)
  const cards = useCards('scenes', items)
  const { dragging, ending } = usePlanDrag(items)
  const [query, setQuery] = useState('')
  const [readiness, setReadiness] = useState<SceneReadiness | ''>('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())

  const sequence = sequenceOf(items)
  const groups = groupsOf(items)
  const scenes = sequence.flatMap((item) =>
    item.typeKey === 'scene' ? [item] : childrenOf(items, item.id)
  )
  const numbers = new Map(scenes.map((scene, index) => [scene.id, index + 1]))
  const chosen = sequence
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => selected.has(item.id) && item.typeKey === 'scene')
  const together =
    chosen.length > 0 && chosen[chosen.length - 1].index - chosen[0].index === chosen.length - 1
  const searching = query.trim() !== '' || readiness !== ''
  const labelName = () => t('scenes.labelDefault', { number: groups.length + 1 })

  const found = scenes
    .filter((scene) => !readiness || scene.readiness === readiness)
    .filter((scene) => !query.trim() || matches(scene, query))
    .map((scene) => ({
      card: scene,
      where: t('scenes.result', {
        place: groups.find((group) => group.id === scene.parentId)?.title ?? t('scenes.noChapter'),
        number: numbers.get(scene.id)
      })
    }))

  function reveal() {
    setQuery('')
    setReadiness('')
  }

  function addScene(parentId: string | null) {
    reveal()
    const title = t('manuscript.defaultTitle.scene', { number: scenes.length + 1 })
    cards.add({ typeKey: 'scene', parentId, title })
  }

  async function group() {
    const id = await groupScenes(
      chosen.map(({ item }) => item.id),
      labelName()
    )
    setSelected(new Set())
    cards.fresh(id)
  }

  function send(scene: ManuscriptItem, target: string) {
    const place =
      target === FREE
        ? { parentId: null, index: childrenOf(items, null).findIndex((item) => item.id === scene.parentId) + 1 }
        : { parentId: target, index: childrenOf(items, target).length }
    void move(scene.id, place).then(() => cards.want(scene.id), ignore)
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function card(scene: ManuscriptItem) {
    const number = numbers.get(scene.id)!
    return (
      <PlanCard
        key={scene.id}
        kind="scenes"
        card={scene}
        number={number}
        fresh={cards.added === scene.id}
        wanted={cards.wanted === scene.id}
        onFocused={cards.settle}
        onDelete={() => cards.discard(scene, number)}
        dragging={dragging(scene)}
        select={
          scene.parentId === null && (
            <input
              type="checkbox"
              aria-label={t('scenes.select', { number })}
              checked={selected.has(scene.id)}
              onChange={() => toggle(scene.id)}
            />
          )
        }
        actions={
          <>
            <IconButton
              label={t('scenes.moveUp', { number })}
              icon="arrow-up"
              disabled={!stepPlace(items, scene.id, -1)}
              onClick={() => cards.step(scene.id, -1)}
            />
            <IconButton
              label={t('scenes.moveDown', { number })}
              icon="arrow-down"
              disabled={!stepPlace(items, scene.id, 1)}
              onClick={() => cards.step(scene.id, 1)}
            />
            {(groups.length > 0 || scene.parentId !== null) && (
              <MoveSelect
                label={t('scenes.moveTo', { number })}
                hint={t('scenes.moveToHint')}
                choices={[
                  ...groups
                    .filter((candidate) => candidate.id !== scene.parentId)
                    .map((candidate) => ({ value: candidate.id, name: candidate.title })),
                  ...(scene.parentId === null ? [] : [{ value: FREE, name: t('scenes.noChapter') }])
                ]}
                onPick={(target) => send(scene, target)}
              />
            )}
          </>
        }
      />
    )
  }

  return (
    <div className="plan">
      <div className="plan-toolbar">
        <button type="button" className="primary" onClick={() => addScene(null)}>
          <Icon name="plus" size={16} />
          {t('scenes.add')}
        </button>
        <button
          type="button"
          onClick={() => {
            reveal()
            cards.add({ typeKey: 'scenegroup', parentId: null, title: labelName() })
          }}
        >
          {t('scenes.addLabel')}
        </button>
        <button type="button" disabled={!together || searching} onClick={() => void group().catch(ignore)}>
          {t('scenes.group')}
        </button>
        {chosen.length > 0 && !together && <span className="muted">{t('scenes.groupHint')}</span>}
        <span className="plan-space" />
        <input
          type="search"
          dir="auto"
          aria-label={t('scenes.search')}
          placeholder={t('scenes.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label={t('scenes.filter')}
          value={readiness}
          onChange={(event) => setReadiness(event.target.value as SceneReadiness | '')}
        >
          <option value="">{t('scenes.anyStatus')}</option>
          {READINESS.map((value) => (
            <option key={value} value={value}>
              {t(`scenes.readiness.${value}`)}
            </option>
          ))}
        </select>
      </div>
      {searching ? (
        <SearchResults
          found={found}
          onOpen={(id) => {
            reveal()
            cards.want(id)
          }}
        />
      ) : (
        <>
          {sequence.length === 0 && <p className="muted">{t('scenes.empty')}</p>}
          <ol className="plan-cards" aria-label={t('scenes.list')}>
            {sequence.map((item) => {
              if (item.typeKey === 'scene') return card(item)
              const inside = childrenOf(items, item.id)
              return (
                <LabelSection
                  key={item.id}
                  group={item}
                  first={!stepPlace(items, item.id, -1)}
                  last={!stepPlace(items, item.id, 1)}
                  fresh={cards.added === item.id}
                  empty={inside.length === 0}
                  dragging={dragging(item)}
                  onFocused={cards.settle}
                  onStep={(step) => cards.step(item.id, step)}
                  onRemove={() => void ungroup(item.id).catch(ignore)}
                  onAdd={() => addScene(item.id)}
                >
                  {inside.map(card)}
                </LabelSection>
              )
            })}
          </ol>
          {ending.active && (
            <div
              className="plan-drop-end"
              data-drop={ending.marked || undefined}
              onDragOver={ending.onOver}
              onDrop={ending.onDrop}
            >
              {t('scenes.dropEnd')}
            </div>
          )}
        </>
      )}
      {cards.confirmation}
    </div>
  )
}
