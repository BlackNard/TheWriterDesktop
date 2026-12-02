import type { ManuscriptItem } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { ScenePoints } from './ScenePoints'
import { useSceneList } from './useSceneList'

export function SceneCards({ chapter }: { chapter: ManuscriptItem }) {
  const { t } = useTranslation()
  const list = useSceneList(chapter.id)

  return (
    <div className="scene-plan">
      {list.scenes.length === 0 && <p className="muted">{t('scenes.empty')}</p>}
      <ol className="scene-cards" aria-label={t('scenes.list', { name: chapter.title })}>
        {list.scenes.map((scene, index) => {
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
            <li
              key={scene.id}
              className="scene-card"
              data-colour={scene.colour}
              aria-label={t('scenes.card', { number })}
            >
              <div className="scene-card-header">
                <span>{t('scenes.card', { number })}</span>
                <span>
                  {control('scenes.moveUp', 'arrow-up', index === 0, () => list.step(scene.id, -1))}
                  {control('scenes.moveDown', 'arrow-down', index === list.scenes.length - 1, () =>
                    list.step(scene.id, 1)
                  )}
                  {control('scenes.delete', 'trash-2', false, () => list.discard(scene, number))}
                </span>
              </div>
              {scene.heading && (
                <p className="scene-card-title" dir="auto">
                  {scene.heading}
                </p>
              )}
              <ScenePoints
                scene={scene}
                number={number}
                fresh={list.added === scene.id}
                onFocused={list.settle}
              />
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={list.add}>
        <Icon name="plus" size={16} />
        {t('scenes.add')}
      </button>
      {list.confirmation}
    </div>
  )
}
