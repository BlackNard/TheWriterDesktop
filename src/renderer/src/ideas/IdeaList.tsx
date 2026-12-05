import type { Idea } from '@shared/types'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorBanner } from '../components/ErrorBanner'
import { Icon } from '../components/Icon'
import { errorKey } from '../errors'
import { useCommands } from '../state/commandStore'
import { useIdeasStore } from '../state/ideasStore'

export function useIdeas() {
  const ideas = useIdeasStore((state) => state.ideas)
  const load = useIdeasStore((state) => state.load)
  const [failure, setFailure] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      await load()
      setFailure(null)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [load])

  useEffect(() => {
    void reload()
  }, [reload])

  return { ideas, failure, reload }
}

const short = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, 40).join('')

export function IdeaList(props: {
  source: ReturnType<typeof useIdeas>
  shown(idea: Idea): boolean
  empty: string
  where?(idea: Idea): string
}) {
  const { t } = useTranslation()
  const capture = useCommands((state) => state.capture)
  const remove = useIdeasStore((state) => state.remove)
  const [doomed, setDoomed] = useState<Idea | null>(null)
  const { ideas, failure, reload } = props.source
  const shown = ideas?.filter(props.shown) ?? []

  return (
    <>
      {failure && (
        <ErrorBanner titleKey="inbox.loadFailed" reasonKey={failure} onRetry={() => void reload()} />
      )}
      {!ideas && !failure && <p role="status">{t('common.loading')}</p>}
      {ideas && shown.length === 0 && <p className="muted">{props.empty}</p>}
      {shown.length > 0 && (
        <ul className="idea-list">
          {shown.map((idea) => {
            const name = t('inbox.delete', { text: short(idea.text) })
            return (
              <li key={idea.id}>
                <div>
                  <button
                    type="button"
                    className="quiet idea-text"
                    dir="auto"
                    title={t('capture.editTitle')}
                    onClick={() => capture(idea)}
                  >
                    {idea.text}
                  </button>
                  {props.where && (
                    <span className="muted idea-where" dir="auto">
                      {props.where(idea)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="quiet"
                  aria-label={name}
                  title={name}
                  onClick={() => setDoomed(idea)}
                >
                  <Icon name="trash-2" size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {doomed && (
        <ConfirmDialog
          title={t('inbox.deleteHeading')}
          confirmLabel={t('inbox.deleteConfirm')}
          onConfirm={async () => {
            await remove(doomed.id)
            setDoomed(null)
          }}
          onCancel={() => setDoomed(null)}
        >
          <p dir="auto">{short(doomed.text)}</p>
        </ConfirmDialog>
      )}
    </>
  )
}
