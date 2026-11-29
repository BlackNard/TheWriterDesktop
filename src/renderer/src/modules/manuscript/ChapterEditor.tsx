import { STATUSES } from '@shared/manuscript'
import type { DocNode, ManuscriptItem, ManuscriptStatus } from '@shared/types'
import { getSchema } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { flushSave, pendingValue } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { editorExtensions } from './editorExtensions'
import { useSavedField } from './useSavedField'
import { WritingSurface } from './WritingSurface'

export const bodyKey = (id: string) => `body:${id}`

type Loaded = { body: DocNode | null } | { failure: string } | null

function readable(body: DocNode | null): boolean {
  if (!body) return true
  try {
    getSchema(editorExtensions(() => '')).nodeFromJSON(body).check()
    return true
  } catch {
    return false
  }
}

async function loadBody(id: string): Promise<DocNode | null> {
  await flushSave(bodyKey(id)).catch(() => undefined)
  const stored = await getApi().manuscript.get(id)
  const unsaved = pendingValue<DocumentNode>(bodyKey(id))
  return unsaved ? (unsaved.toJSON() as DocNode) : stored.body
}

function Header(props: {
  item: ManuscriptItem
  previous: ManuscriptItem | undefined
  next: ManuscriptItem | undefined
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

  const header = <Header item={props.item} previous={props.previous} next={props.next} />

  if (loaded && 'body' in loaded && readable(loaded.body)) {
    return <WritingSurface item={props.item} body={loaded.body} header={header} />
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
