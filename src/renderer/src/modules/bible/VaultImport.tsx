import { IDEA_LIMIT } from '@shared/ideas'
import { NOTE_LIMITS } from '@shared/notes'
import type { BibleEntry } from '@shared/types'
import {
  VAULT_KINDS,
  type VaultChoice,
  type VaultKind,
  type VaultNote,
  type VaultResult,
  type VaultScan
} from '@shared/vault'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Dialog } from '../../components/Dialog'
import { errorKey } from '../../errors'

const PAGE = 40
const PROFILE_KINDS: VaultKind[] = ['character', 'location', 'term']

interface Row {
  kind: VaultKind
  owner: string
}

const fits = (note: VaultNote, kind: VaultKind) => kind !== 'idea' || note.length <= IDEA_LIMIT

export function VaultImport({
  projectId,
  entries,
  onDone
}: {
  projectId: string
  entries: BibleEntry[]
  onDone(): void
}) {
  const { t } = useTranslation()
  const [scan, setScan] = useState<VaultScan | null>(null)
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [folder, setFolder] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<VaultResult | null>(null)

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setFailure(null)
    try {
      return await action()
    } catch (error) {
      setFailure(errorKey(error))
      return undefined
    } finally {
      setBusy(false)
    }
  }

  async function open() {
    const found = await run(() => getApi().vault.scan())
    if (!found) return
    setScan(found)
    setFolder(null)
    setPage(0)
    setDone(null)
    setRows(
      Object.fromEntries(
        found.notes.map((note) => [
          note.key,
          { kind: fits(note, note.suggestion) ? note.suggestion : 'term', owner: '' }
        ])
      )
    )
  }

  function close() {
    if (busy) return
    setScan(null)
    setDone(null)
    setFailure(null)
  }

  const notes = scan?.notes ?? []
  const shown = notes.filter((note) => folder === null || note.folder === folder)
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const folders = [...new Set(notes.map((note) => note.folder))]
  const newProfiles = notes.filter((note) => PROFILE_KINDS.includes(rows[note.key]?.kind))
  const ownerExists = (value: string) =>
    value.startsWith('e:')
      ? entries.some((entry) => `e:${entry.id}` === value)
      : newProfiles.some((note) => `k:${note.key}` === value)
  const homeless = notes.filter(
    (note) => rows[note.key]?.kind === 'note' && !ownerExists(rows[note.key].owner)
  )
  const chosen = notes.filter((note) => rows[note.key]?.kind !== 'skip')
  const perProfile = new Map<string, number>()
  for (const note of chosen) {
    const { kind, owner } = rows[note.key]
    if (kind !== 'note' || !owner) continue
    perProfile.set(owner, (perProfile.get(owner) ?? 0) + 1)
  }
  const crowded = [...perProfile.values()].some((count) => count > NOTE_LIMITS.notes)

  function set(keys: string[], change: Partial<Row>) {
    setRows((now) => {
      const next = { ...now }
      for (const key of keys) next[key] = { ...next[key], ...change }
      return next
    })
  }

  async function apply() {
    const choices: VaultChoice[] = chosen.map((note) => {
      const { kind, owner } = rows[note.key]
      if (kind !== 'note') return { key: note.key, kind }
      const value = owner.slice(2)
      return {
        key: note.key,
        kind,
        owner: owner.startsWith('e:') ? { entryId: value } : { key: value }
      }
    })
    const result = await run(() => getApi().vault.apply(projectId, choices))
    if (!result) return
    setDone(result)
    onDone()
  }

  const kindOptions = (allowed: (kind: VaultKind) => boolean) =>
    VAULT_KINDS.map((kind) => (
      <option key={kind} value={kind} disabled={!allowed(kind)}>
        {t(`vault.kind.${kind}`)}
      </option>
    ))

  const ownerSelect = (label: string, value: string, change: (owner: string) => void) => (
    <select aria-label={label} value={value} onChange={(event) => change(event.target.value)}>
      <option value="">{t('vault.chooseProfile')}</option>
      {entries.map((entry) => (
        <option key={entry.id} value={`e:${entry.id}`}>
          {entry.title}
        </option>
      ))}
      {newProfiles.map((note) => (
        <option key={note.key} value={`k:${note.key}`}>
          {t('vault.newProfile', { name: note.title })}
        </option>
      ))}
    </select>
  )

  return (
    <>
      <button type="button" className="wbtn wbtn-secondary wbtn-md" disabled={busy} onClick={() => void open()}>
        {t('vault.open')}
      </button>
      {failure && !scan && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
      {scan && (
        <Dialog title={t('vault.title', { name: scan.name })} onClose={close}>
          <div className="vault">
            {done ? (
              <p role="status">{t('vault.done', { ...done })}</p>
            ) : (
              <>
                <p className="muted">{t('vault.hint')}</p>
                {scan.skipped > 0 && <p>{t('vault.skipped', { number: scan.skipped })}</p>}
                {notes.length === 0 && <p>{t('vault.none')}</p>}
                <div className="vault-bar">
                  <select
                    aria-label={t('vault.folder')}
                    value={folder === null ? '*' : `f:${folder}`}
                    onChange={(event) => {
                      const value = event.target.value
                      setFolder(value === '*' ? null : value.slice(2))
                      setPage(0)
                    }}
                  >
                    <option value="*">{t('vault.allFolders')}</option>
                    {folders.map((name) => (
                      <option key={name} value={`f:${name}`}>
                        {name || t('vault.top')}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t('vault.moveAll')}
                    value=""
                    onChange={(event) => {
                      const kind = event.target.value as VaultKind
                      const keys = shown.filter((note) => fits(note, kind)).map((note) => note.key)
                      set(keys, { kind })
                    }}
                  >
                    <option value="">{t('vault.moveAll')}</option>
                    {kindOptions(() => true)}
                  </select>
                  {shown.some((note) => rows[note.key].kind === 'note') &&
                    ownerSelect(t('vault.ownerAll'), '', (owner) =>
                      set(
                        shown.filter((note) => rows[note.key].kind === 'note').map((n) => n.key),
                        { owner }
                      )
                    )}
                </div>
                <ul className="vault-list">
                  {shown.slice(page * PAGE, (page + 1) * PAGE).map((note) => (
                    <li key={note.key}>
                      <div className="vault-note">
                        <strong>
                          <bdi>{note.title}</bdi>
                        </strong>
                        <span className="muted">
                          <bdi>{note.folder || t('vault.top')}</bdi>
                        </span>
                        <p className="muted" dir="auto">
                          {note.preview}
                        </p>
                      </div>
                      <select
                        aria-label={t('vault.placeFor', { name: note.title })}
                        value={rows[note.key].kind}
                        onChange={(event) =>
                          set([note.key], { kind: event.target.value as VaultKind })
                        }
                      >
                        {kindOptions((kind) => fits(note, kind))}
                      </select>
                      {rows[note.key].kind === 'note' &&
                        ownerSelect(
                          t('vault.profileFor', { name: note.title }),
                          rows[note.key].owner,
                          (owner) => set([note.key], { owner })
                        )}
                    </li>
                  ))}
                </ul>
                {pages > 1 && (
                  <div className="vault-bar">
                    <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
                      {t('vault.previous')}
                    </button>
                    <span>{t('vault.page', { page: page + 1, pages })}</span>
                    <button
                      type="button"
                      disabled={page >= pages - 1}
                      onClick={() => setPage(page + 1)}
                    >
                      {t('vault.next')}
                    </button>
                  </div>
                )}
                {crowded && <p>{t('vault.crowded', { number: NOTE_LIMITS.notes })}</p>}
                {homeless.length > 0 && <p>{t('vault.homeless', { number: homeless.length })}</p>}
              </>
            )}
            {failure && (
              <p className="error" role="alert">
                {t(failure)}
              </p>
            )}
            <div className="actions">
              <button type="button" disabled={busy} data-autofocus onClick={close}>
                {t(done ? 'vault.close' : 'common.cancel')}
              </button>
              {!done && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy || crowded || chosen.length === 0 || homeless.length > 0}
                  onClick={() => void apply()}
                >
                  {t('vault.run', { number: chosen.length })}
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
