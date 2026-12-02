import { STATUSES } from '@shared/manuscript'
import type { DocNode, ManuscriptItem, ManuscriptStatus } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { flushSave, pendingValue } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWritingModes } from '../../state/writingModes'
import { readable } from './readable'
import { SceneCards } from './SceneCards'
import { useSavedField } from './useSavedField'
import { bodyKey } from './useTextEditor'
import { WritingSurface } from './WritingSurface'

const PLAN_KEY = 'manuscript.scenePlan'

function storedPlan(): boolean {
  try {
    return localStorage.getItem(PLAN_KEY) === 'open'
  } catch {
    return false
  }
}

function rememberPlan(open: boolean): void {
  try {
    localStorage.setItem(PLAN_KEY, open ? 'open' : 'closed')
  } catch {
    return
  }
}

type Loaded = { body: DocNode | null } | { failure: string } | null

export async function loadBody(id: string): Promise<DocNode | null> {
  await flushSave(bodyKey(id)).catch(() => undefined)
  const stored = await getApi().manuscript.get(id)
  const unsaved = pendingValue<DocumentNode>(bodyKey(id))
  const body = unsaved ? (unsaved.toJSON() as DocNode) : stored.body
  return body?.content ? body : null
}

function Header(props: {
  item: ManuscriptItem
  previous: ManuscriptItem | undefined
  next: ManuscriptItem | undefined
  planOpen: boolean
  onPlan(): void
}) {
  const { t } = useTranslation()
  const { item, previous, next } = props
  const update = useManuscriptStore((state) => state.update)
  const title = useSavedField(item.id, 'title', item.title)
  const base = `/project/${item.projectId}/manuscript`
  const neighbour = (target: ManuscriptItem | undefined, label: string, icon: string) =>
    target && (
      <Link
        to={`${base}/${target.id}`}
        className="icon-link"
        aria-label={label}
        title={`${label}: ${target.title}`}
      >
        <Icon name={icon} size={16} />
      </Link>
    )

  return (
    <header className="writing-header">
      <Link to={base} className="back-link">
        {t('editor.back')}
      </Link>
      <span className="writing-neighbours">
        {neighbour(previous, t('editor.previous'), 'chevron-up')}
        {neighbour(next, t('editor.next'), 'chevron-down')}
      </span>
      <input
        type="text"
        className="writing-title"
        aria-label={t('manuscript.title')}
        dir="auto"
        maxLength={200}
        {...title}
      />
      <button type="button" aria-pressed={props.planOpen} onClick={props.onPlan}>
        {t('scenes.plan')}
      </button>
      <select
        aria-label={t('manuscript.status')}
        value={item.status}
        onChange={(event) =>
          void update(item.id, { status: event.target.value as ManuscriptStatus }).catch(
            () => undefined
          )
        }
      >
        {STATUSES.map((status) => (
          <option key={status} value={status}>
            {t(`manuscript.statuses.${status}`)}
          </option>
        ))}
      </select>
    </header>
  )
}

export function ChapterEditor(props: {
  item: ManuscriptItem
  previous: ManuscriptItem | undefined
  next: ManuscriptItem | undefined
}) {
  const { t } = useTranslation()
  const { id } = props.item
  const [loaded, setLoaded] = useState<Loaded>(null)
  const [planOpen, setPlanOpen] = useState(storedPlan)
  const focus = useWritingModes((state) => state.focus)

  const load = useCallback(async () => {
    setLoaded(null)
    try {
      setLoaded({ body: await loadBody(id) })
    } catch (error) {
      setLoaded({ failure: errorKey(error) })
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const opens = useMemo(
    () => loaded !== null && 'body' in loaded && readable(loaded.body),
    [loaded]
  )

  function togglePlan() {
    setPlanOpen(!planOpen)
    rememberPlan(!planOpen)
  }

  const header = (
    <Header
      item={props.item}
      previous={props.previous}
      next={props.next}
      planOpen={planOpen}
      onPlan={togglePlan}
    />
  )

  if (opens && loaded && 'body' in loaded) {
    return (
      <div className="chapter-layout">
        <WritingSurface item={props.item} body={loaded.body} header={header} />
        {planOpen && !focus && (
          <aside className="scene-aside" aria-label={t('scenes.plan')}>
            <Link
              to={`/project/${props.item.projectId}/manuscript/scenes?chapter=${id}`}
              className="button-link"
            >
              {t('scenes.openView')}
            </Link>
            <SceneCards chapter={props.item} />
          </aside>
        )}
      </div>
    )
  }

  return (
    <section className="writing">
      {header}
      {!loaded && <p role="status">{t('common.loading')}</p>}
      {loaded && 'failure' in loaded && (
        <ErrorBanner
          titleKey="editor.loadFailed"
          reasonKey={loaded.failure}
          onRetry={() => void load()}
        />
      )}
      {loaded && 'body' in loaded && (
        <p className="banner error" role="alert">
          {t('editor.unreadable')}
        </p>
      )}
    </section>
  )
}
