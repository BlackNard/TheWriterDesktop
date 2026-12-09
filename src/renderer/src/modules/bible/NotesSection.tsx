import { NOTE_TEMPLATES, templateBody } from '@shared/notes'
import type { Backlink, BibleEntry, LinkTarget, NoteDocument, NoteEntry } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import type { DocNode } from '@shared/types'
import { discardSaves, flushSave, pendingValue } from '../../state/autosave'
import { trackSave } from '../../state/flush'
import { NoteEditor, noteKey } from './NoteEditor'

function useNotes(ownerId: string, projectId: string) {
  const [notes, setNotes] = useState<NoteEntry[] | null>(null)
  const [targets, setTargets] = useState<LinkTarget[]>([])
  const [failure, setFailure] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [list, linkables] = await Promise.all([
        getApi().notes.list(ownerId),
        getApi().notes.linkables(projectId)
      ])
      setNotes(list)
      setTargets(linkables)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [ownerId, projectId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { notes, setNotes, targets, failure, setFailure, refresh }
}

function Backlinks({ noteId, ownerId }: { noteId: string; ownerId: string }) {
  const { t } = useTranslation()
  const [links, setLinks] = useState<Backlink[]>([])
  useEffect(() => {
    let current = true
    getApi()
      .notes.backlinks(noteId)
      .then(
        (found) => current && setLinks(found),
        () => undefined
      )
    return () => {
      current = false
    }
  }, [noteId])
  if (links.length === 0) return null
  return (
    <div className="backlinks">
      <h3>{t('bible.linkedFrom')}</h3>
      <ul>
        {links.map((link) => (
          <li key={link.noteId}>
            <Link to={`../${link.ownerId}?tab=notes`} relative="path" state={{ note: link.noteId }}>
              <bdi>{link.noteTitle}</bdi>
            </Link>{' '}
            <span className="muted">
              <bdi>{link.ownerId === ownerId ? t('bible.thisProfile') : link.ownerTitle}</bdi>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function NotesSection({
  entry,
  direction
}: {
  entry: BibleEntry
  direction: 'ltr' | 'rtl'
}) {
  const { t } = useTranslation()
  const { notes, setNotes, targets, failure, setFailure, refresh } = useNotes(
    entry.id,
    entry.projectId
  )
  const location = useLocation()
  const navigate = useNavigate()
  const asked = (location.state as { note?: string } | null)?.note
  const [selectedId, setSelectedId] = useState<string | null>(asked ?? null)
  const [document, setDocument] = useState<NoteDocument | null>(null)
  const [title, setTitle] = useState('')
  const [revision, setRevision] = useState(0)
  const seenTitle = useRef(entry.title)
  const [tag, setTag] = useState('')
  const [deleting, setDeleting] = useState<NoteEntry | null>(null)
  const headingId = useId()

  useEffect(() => {
    if (asked) setSelectedId(asked)
  }, [asked, location.key])

  useEffect(() => {
    if (!selectedId) {
      setDocument(null)
      return
    }
    let current = true
    void (async () => {
      await flushSave(noteKey(selectedId)).catch(() => undefined)
      try {
        const stored = await getApi().notes.get(selectedId)
        const unsaved = pendingValue<DocumentNode>(noteKey(selectedId))
        const loaded = unsaved ? { ...stored, body: unsaved.toJSON() as DocNode } : stored
        if (current && loaded.ownerId === entry.id) {
          setDocument(loaded)
          setTitle(loaded.title)
        } else if (current) {
          setSelectedId(null)
        }
      } catch (error) {
        if (current) {
          setSelectedId(null)
          setFailure(errorKey(error))
        }
      }
    })()
    return () => {
      current = false
    }
  }, [selectedId, entry.id, revision, setFailure])

  useEffect(() => {
    if (seenTitle.current === entry.title) return
    seenTitle.current = entry.title
    setRevision((now) => now + 1)
    void refresh()
  }, [entry.title, refresh])

  async function create(
    typeKey: 'note' | 'folder',
    name: string,
    folderId: string | null,
    body?: object
  ) {
    setFailure(null)
    try {
      const made = await trackSave(
        getApi().notes.create(entry.id, {
          typeKey,
          folderId,
          title: name,
          ...(body ? { body: body as never } : {})
        })
      )
      setNotes(made.notes)
      void refresh()
      if (typeKey === 'note') setSelectedId(made.id)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  async function renameSelected() {
    if (!document) return
    const next = title.trim()
    if (next === document.title) {
      setTitle(document.title)
      return
    }
    try {
      const renamed = await trackSave(getApi().notes.rename(document.id, next))
      setDocument({ ...document, title: renamed.title })
      void refresh()
    } catch (error) {
      setTitle(document.title)
      setFailure(errorKey(error))
    }
  }

  async function moveSelected(folderId: string | null) {
    if (!document) return
    try {
      setNotes(await trackSave(getApi().notes.move(document.id, folderId)))
      setDocument({ ...document, folderId })
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  async function transferSelected(ownerId: string) {
    if (!document) return
    const { id } = document
    try {
      await flushSave(noteKey(id))
      const left = await trackSave(getApi().notes.transfer(id, ownerId))
      setNotes(left)
      setSelectedId(null)
      void refresh()
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  function open(id: string) {
    const target = targets.find((candidate) => candidate.id === id)
    if (!target) {
      setFailure('bible.linkMissing')
      return
    }
    if (target.typeKey === 'note') {
      void navigate(`/project/${entry.projectId}/bible/${target.ownerId}?tab=notes`, {
        state: { note: target.id }
      })
    } else {
      void navigate(`/project/${entry.projectId}/bible/${target.id}`)
    }
  }

  const templates = NOTE_TEMPLATES[entry.typeKey]
  const folders = (notes ?? []).filter((note) => note.typeKey === 'folder')
  const allTags = [...new Set((notes ?? []).flatMap((note) => note.tags))].sort((a, b) =>
    a.localeCompare(b)
  )
  const shown = (note: NoteEntry) => tag === '' || note.tags.includes(tag)

  function row(note: NoteEntry) {
    return (
      <li key={note.id}>
        <button
          type="button"
          className="note-item"
          aria-current={note.id === selectedId ? 'true' : undefined}
          onClick={() => setSelectedId(note.id)}
        >
          <Icon name="notebook-pen" size={16} />
          <bdi>{note.title}</bdi>
        </button>
      </li>
    )
  }

  return (
    <section className="notes-workspace" aria-labelledby={headingId}>
      <h2 id={headingId} className="visually-hidden">
        {t('bible.notes')}
      </h2>
      <aside className="notes-side">
        <div className="notes-bar">
          <button
            type="button"
            className="primary"
            onClick={() => void create('note', t('bible.untitledNote'), null)}
          >
            <Icon name="plus" size={16} />
            {t('bible.newNote')}
          </button>
          <button
            type="button"
            onClick={() => void create('folder', t('bible.untitledFolder'), null)}
          >
            {t('bible.newFolder')}
          </button>
          <select
            aria-label={t('bible.fromTemplate')}
            value=""
            onChange={(event) => {
              const template = templates.find((candidate) => candidate.key === event.target.value)
              if (!template) return
              const kind = entry.typeKey
              void create(
                'note',
                t(`bible.template.${kind}.${template.key}.title`),
                null,
                templateBody(template, (section) =>
                  t(`bible.template.${kind}.${template.key}.${section}`)
                )
              )
            }}
          >
            <option value="">{t('bible.fromTemplate')}</option>
            {templates.map((template) => (
              <option key={template.key} value={template.key}>
                {t(`bible.template.${entry.typeKey}.${template.key}.title`)}
              </option>
            ))}
          </select>
          {allTags.length > 0 && (
            <select
              aria-label={t('bible.filterNotes')}
              value={tag}
              onChange={(event) => setTag(event.target.value)}
            >
              <option value="">{t('bible.allTags')}</option>
              {allTags.map((name) => (
                <option key={name} value={name}>
                  #{name}
                </option>
              ))}
            </select>
          )}
        </div>
        {failure && (
          <p className="error" role="alert">
            {t(failure)}
          </p>
        )}
        {notes && notes.length === 0 && <p className="muted">{t('bible.noNotes')}</p>}
        {notes && notes.length > 0 && (
          <ul className="note-list" aria-label={t('bible.noteList')}>
            {notes
              .filter((note) => note.typeKey === 'note' && note.folderId === null && shown(note))
              .map(row)}
            {folders.map((folder) => (
              <li key={folder.id}>
                <div className="note-folder">
                  <Icon name="folder" size={16} />
                  <bdi>{folder.title}</bdi>
                  <button
                    type="button"
                    aria-label={t('bible.deleteFolder', { name: folder.title })}
                    onClick={() => setDeleting(folder)}
                  >
                    <Icon name="trash-2" size={14} />
                  </button>
                </div>
                <ul>
                  {notes.filter((note) => note.folderId === folder.id && shown(note)).map(row)}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <Backlinks noteId={entry.id} ownerId={entry.id} />
      </aside>
      <div className="notes-main">
        {!document && <p className="muted notes-empty">{t('bible.pickNote')}</p>}
        {document && (
          <div className="note-open" key={`${document.id}:${revision}`}>
            <div className="note-head">
              <input
                type="text"
                aria-label={t('bible.noteTitle')}
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={() => void renameSelected()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') setTitle(document.title)
                }}
              />
              <select
                aria-label={t('bible.folder')}
                value={document.folderId ?? ''}
                onChange={(event) => void moveSelected(event.target.value || null)}
              >
                <option value="">{t('bible.noFolder')}</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.title}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('bible.moveToProfile')}
                value=""
                onChange={(event) => {
                  if (event.target.value) void transferSelected(event.target.value)
                }}
              >
                <option value="">{t('bible.moveToProfile')}</option>
                {targets
                  .filter((target) => target.typeKey !== 'note' && target.id !== entry.id)
                  .map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.title}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="danger"
                onClick={() => setDeleting(notes?.find((note) => note.id === document.id) ?? null)}
              >
                {t('common.delete')}
              </button>
            </div>
            <NoteEditor
              note={document}
              direction={direction}
              targets={targets}
              onSaved={() => void refresh()}
              onOpen={open}
            />
            <Backlinks noteId={document.id} ownerId={entry.id} />
          </div>
        )}
      </div>
      {deleting && (
        <ConfirmDialog
          title={t('bible.deleteNoteHeading', { name: deleting.title })}
          confirmLabel={t('bible.deleteNoteConfirm')}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const gone = [
              deleting.id,
              ...(notes ?? []).filter((n) => n.folderId === deleting.id).map((n) => n.id)
            ]
            const left = await trackSave(getApi().notes.delete(deleting.id))
            discardSaves(gone)
            setNotes(left)
            if (selectedId && gone.includes(selectedId)) setSelectedId(null)
            setDeleting(null)
            void refresh()
          }}
        >
          <p>
            {t(deleting.typeKey === 'folder' ? 'bible.deleteFolderBody' : 'bible.deleteNoteBody')}
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
