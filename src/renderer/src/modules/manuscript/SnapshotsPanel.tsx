import type { Direction, Restored, Snapshot, SnapshotDocument } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useSingleFlight } from '../../components/useSingleFlight'
import { errorKey } from '../../errors'
import { flushSave } from '../../state/autosave'
import { UnreadableSnapshot, UnsavedText } from './restore'
import { SnapshotPreview } from './SnapshotPreview'
import { bodyKey } from './useTextEditor'

type Question =
  | { kind: 'restore' | 'delete'; snapshot: Snapshot }
  | { kind: 'undo'; backup: string }

function moment(language: string, date: Date): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function Entry(props: {
  snapshot: Snapshot
  name: string
  onPreview(): void
  onRestore(): void
  onDelete(): void
}) {
  const { t, i18n } = useTranslation()
  const nameId = useId()
  const { createdAt, wordCount } = props.snapshot
  const action = (label: string, onClick: () => void) => (
    <button type="button" aria-describedby={nameId} onClick={onClick}>
      {t(label)}
    </button>
  )
  return (
    <li className="snapshot">
      <bdi id={nameId} className="snapshot-name">
        {props.name}
      </bdi>
      <span className="muted">{moment(i18n.language, new Date(createdAt))}</span>
      <span className="muted">
        {t('manuscript.words', { number: wordCount.toLocaleString(i18n.language) })}
      </span>
      <span className="snapshot-actions">
        {action('snapshots.preview', props.onPreview)}
        {action('snapshots.restore', props.onRestore)}
        {action('common.delete', props.onDelete)}
      </span>
    </li>
  )
}

export function SnapshotsPanel(props: {
  itemId: string
  direction: Direction
  undo: string | null
  onUndo(backup: string | null): void
  restore(snapshotId: string): Promise<Restored>
}) {
  const { t, i18n } = useTranslation()
  const { itemId, undo, onUndo } = props
  const [list, setList] = useState<Snapshot[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const [preview, setPreview] = useState<SnapshotDocument | null>(null)
  const taking = useSingleFlight()
  const reading = useSingleFlight()
  const asked = useRef(0)

  const load = useCallback(async () => {
    const turn = ++asked.current
    try {
      const found = await getApi().snapshots.list(itemId)
      if (turn !== asked.current) return
      setList(found)
      setLoadFailure(null)
    } catch (error) {
      if (turn === asked.current) setLoadFailure(errorKey(error))
    }
  }, [itemId])

  useEffect(() => {
    void load()
  }, [load])

  const label = (snapshot: Snapshot) =>
    snapshot.kind === 'restore' ? t('snapshots.beforeRestore') : snapshot.name

  function forget() {
    setNotice(null)
    taking.forget()
    reading.forget()
  }

  async function take() {
    const typed = name
    try {
      await flushSave(bodyKey(itemId))
    } catch {
      setNotice('snapshots.notTaken')
      return
    }
    await getApi().snapshots.create(itemId, typed.trim() || moment(i18n.language, new Date()))
    setName((now) => (now === typed ? '' : now))
    await load()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    forget()
    void taking.run(take)
  }

  function ask(next: Question) {
    forget()
    setQuestion(next)
  }

  async function restore(snapshotId: string, undoing: boolean) {
    try {
      const restored = await props.restore(snapshotId)
      onUndo(undoing ? null : restored.backup.id)
    } catch (error) {
      if (error instanceof UnsavedText) setNotice('snapshots.notRestored')
      else if (error instanceof UnreadableSnapshot) setNotice('editor.unreadable')
      else throw error
    }
    setQuestion(null)
    await load()
  }

  async function remove(snapshotId: string) {
    await getApi().snapshots.remove(snapshotId)
    if (snapshotId === undo) onUndo(null)
    setQuestion(null)
    await load()
  }

  const failure = notice ?? taking.failure ?? reading.failure

  return (
    <>
      <aside className="snapshots-panel" aria-label={t('snapshots.title')}>
        <h2>{t('snapshots.title')}</h2>
        <form className="snapshot-form" onSubmit={submit}>
          <input
            type="text"
            dir="auto"
            maxLength={200}
            aria-label={t('snapshots.name')}
            placeholder={t('snapshots.name')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" disabled={taking.busy}>
            {t('snapshots.take')}
          </button>
        </form>
        {failure && (
          <p className="banner error" role="alert">
            {t(failure)}
          </p>
        )}
        {undo && (
          <button type="button" onClick={() => ask({ kind: 'undo', backup: undo })}>
            {t('snapshots.undo')}
          </button>
        )}
        {loadFailure && (
          <ErrorBanner
            titleKey="snapshots.loadFailed"
            reasonKey={loadFailure}
            onRetry={() => void load()}
          />
        )}
        {list?.length === 0 && <p className="muted">{t('snapshots.none')}</p>}
        {list && list.length > 0 && (
          <ul className="snapshot-list">
            {list.map((snapshot) => (
              <Entry
                key={snapshot.id}
                snapshot={snapshot}
                name={label(snapshot)}
                onPreview={() => {
                  forget()
                  void reading.run(async () => setPreview(await getApi().snapshots.get(snapshot.id)))
                }}
                onRestore={() => ask({ kind: 'restore', snapshot })}
                onDelete={() => ask({ kind: 'delete', snapshot })}
              />
            ))}
          </ul>
        )}
      </aside>
      {preview && (
        <SnapshotPreview
          title={label(preview)}
          body={preview.body}
          direction={props.direction}
          onClose={() => setPreview(null)}
        />
      )}
      {question?.kind === 'restore' && (
        <ConfirmDialog
          title={t('snapshots.restoreTitle', { name: label(question.snapshot) })}
          confirmLabel={t('snapshots.restore')}
          onConfirm={() => restore(question.snapshot.id, false)}
          onCancel={() => setQuestion(null)}
        >
          <p>{t('snapshots.restoreBody')}</p>
        </ConfirmDialog>
      )}
      {question?.kind === 'undo' && (
        <ConfirmDialog
          title={t('snapshots.undoTitle')}
          confirmLabel={t('snapshots.undo')}
          onConfirm={() => restore(question.backup, true)}
          onCancel={() => setQuestion(null)}
        >
          <p>{t('snapshots.restoreBody')}</p>
        </ConfirmDialog>
      )}
      {question?.kind === 'delete' && (
        <ConfirmDialog
          title={t('snapshots.deleteTitle', { name: label(question.snapshot) })}
          confirmLabel={t('common.delete')}
          onConfirm={() => remove(question.snapshot.id)}
          onCancel={() => setQuestion(null)}
        >
          <p>{t('snapshots.deleteBody')}</p>
        </ConfirmDialog>
      )}
    </>
  )
}
