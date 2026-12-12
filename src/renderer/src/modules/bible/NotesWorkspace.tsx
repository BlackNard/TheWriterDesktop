import { NOTE_TEMPLATES, templateBody } from '@shared/notes'
import type { BibleEntry, DocNode, LinkTarget, NoteDocument, NoteEntry } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { discardSaves, flushSave, pendingValue } from '../../state/autosave'
import { trackSave } from '../../state/flush'
import { SaveIndicator } from '../manuscript/SaveIndicator'
import { Backlinks } from './Backlinks'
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

export function NotesWorkspace({ entry, direction }: { entry: BibleEntry; direction: 'ltr' | 'rtl' }) {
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
  const [query, setQuery] = useState('')
  const [deleting, setDeleting] = useState<NoteEntry | null>(null)
  const [menu, setMenu] = useState(false)
  const [folderName, setFolderName] = useState<string | null>(null)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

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
        if (current && loaded.filedUnder.includes(entry.id)) {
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
      setFailure(null)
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
      const id = document.id
      const renamed = await trackSave(getApi().notes.rename(id, next))
      setDocument((now) => (now && now.id === id ? { ...now, title: renamed.title } : now))
      void refresh()
    } catch (error) {
      setTitle(document.title)
      setFailure(errorKey(error))
    }
  }

  async function moveNote(id: string, folderId: string | null) {
    try {
      setNotes(await trackSave(getApi().notes.move(id, folderId)))
      setDocument((now) => (now && now.id === id ? { ...now, folderId } : now))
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

  async function removeSelected() {
    if (!document) return
    const { id } = document
    try {
      await flushSave(noteKey(id))
      await trackSave(getApi().notes.unfile(id, entry.id))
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
    if (target.typeKey === 'note' && target.ownerId === '') {
      void navigate(`/project/${entry.projectId}/notebook/${target.id}`)
    } else if (target.typeKey === 'note') {
      void navigate(`/project/${entry.projectId}/bible/${target.ownerId}?tab=notes`, {
        state: { note: target.id }
      })
    } else {
      void navigate(`/project/${entry.projectId}/bible/${target.id}`)
    }
  }

  function addFolder(event: FormEvent) {
    event.preventDefault()
    const name = (folderName ?? '').trim()
    if (name === '') return
    setFolderName(null)
    void create('folder', name, null)
  }

  function drop(event: DragEvent, folderId: string | null) {
    event.preventDefault()
    const id = dragging ?? event.dataTransfer.getData('text/plain')
    setDragging(null)
    setOver(null)
    const found = notes?.find((note) => note.id === id)
    if (found && found.typeKey === 'note' && found.folderId !== folderId) void moveNote(id, folderId)
  }

  const templates = NOTE_TEMPLATES[entry.typeKey]
  const all = notes ?? []
  const folders = all.filter((note) => note.typeKey === 'folder')
  const allTags = [...new Set(all.flatMap((note) => note.tags))].sort((a, b) => a.localeCompare(b))
  const needle = query.trim().toLocaleLowerCase()
  const shown = (note: NoteEntry) =>
    (tag === '' || note.tags.includes(tag)) &&
    (needle === '' || note.title.toLocaleLowerCase().includes(needle))
  const loose = all.filter((note) => note.typeKey === 'note' && note.folderId === null && shown(note))
  const count = all.filter((note) => note.typeKey === 'note').length

  function row(note: NoteEntry) {
    return (
      <li
        key={note.id}
        draggable={note.ownerId === entry.id}
        className={note.id === selectedId ? 'bw-note active' : 'bw-note'}
        onDragStart={(event) => {
          setDragging(note.id)
          event.dataTransfer.setData('text/plain', note.id)
          event.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => {
          setDragging(null)
          setOver(null)
        }}
      >
        <button
          type="button"
          className="bw-note-open"
          aria-current={note.id === selectedId ? 'true' : undefined}
          onClick={() => setSelectedId(note.id)}
        >
          <Icon name="file-text" size={15} />
          <bdi className="bw-note-title">{note.title}</bdi>
        </button>
        {note.tags.length > 0 && (
          <span className="bw-note-tags">
            {note.tags.map((name) => (
              <button
                key={name}
                type="button"
                className={name === tag ? 'bw-chip active' : 'bw-chip'}
                aria-label={t('bible.filterByTag', { name })}
                onClick={() => setTag(name === tag ? '' : name)}
              >
                #{name}
              </button>
            ))}
          </span>
        )}
      </li>
    )
  }

  return (
    <section className="bw-notes" aria-label={t('bible.notes')}>
      <aside
        className="bw-notes-side"
        aria-label={t('bible.noteList')}
        onDragOver={(event) => dragging && event.preventDefault()}
        onDrop={(event) => drop(event, null)}
      >
        <div className="bw-notes-actions">
          <div
            className="bw-split"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && menu) {
                event.stopPropagation()
                setMenu(false)
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setMenu(false)
            }}
          >
            <Button
              variant="primary"
              size="sm"
              className="bw-split-main"
              onClick={() => void create('note', t('bible.untitledNote'), null)}
            >
              <Icon name="plus" size={14} />
              {t('bible.newNote')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="bw-split-more"
              aria-label={t('bible.fromTemplate')}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Icon name="chevron-down" size={14} />
            </Button>
            {menu && (
              <div className="bw-menu" role="menu" aria-label={t('bible.fromTemplate')}>
                {templates.map((template) => (
                  <button
                    key={template.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false)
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
                    {t(`bible.template.${entry.typeKey}.${template.key}.title`)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button size="sm" onClick={() => setFolderName('')}>
            <Icon name="folder-plus" size={14} />
            {t('bible.newFolder')}
          </Button>
        </div>
        {folderName !== null && (
          <form className="bw-folder-form" onSubmit={addFolder}>
            <input
              type="text"
              autoFocus
              aria-label={t('bible.folderName')}
              value={folderName}
              maxLength={200}
              onChange={(event) => setFolderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation()
                  setFolderName(null)
                }
              }}
            />
            <Button type="submit" variant="primary" size="sm" disabled={folderName.trim() === ''}>
              {t('common.create')}
            </Button>
            <Button size="sm" onClick={() => setFolderName(null)}>
              {t('common.cancel')}
            </Button>
          </form>
        )}
        <div className="bw-search bw-search-small">
          <Icon name="search" size={14} />
          <input
            type="search"
            aria-label={t('bible.searchNotes')}
            placeholder={t('bible.searchNotes')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {allTags.length > 0 && (
          <div className="bw-tag-row" role="group" aria-label={t('bible.filterNotes')}>
            {allTags.map((name) => (
              <button
                key={name}
                type="button"
                className={name === tag ? 'bw-chip active' : 'bw-chip'}
                aria-pressed={name === tag}
                onClick={() => setTag(name === tag ? '' : name)}
              >
                #{name}
              </button>
            ))}
          </div>
        )}
        {tag !== '' && (
          <p className="bw-banner" role="status">
            <span>{t('bible.showingTag', { name: tag })}</span>
            <button type="button" onClick={() => setTag('')}>
              {t('bible.clearFilter')}
            </button>
          </p>
        )}
        {failure && (
          <p className="bw-error" role="alert">
            {t(failure)}
          </p>
        )}
        {notes && count === 0 && folders.length === 0 && <p className="muted">{t('bible.noNotes')}</p>}
        <ul className="bw-note-list" aria-label={t('bible.noteList')}>
          {loose.map(row)}
          {folders.map((folder) => {
            const inside = all.filter((note) => note.folderId === folder.id)
            const visible = inside.filter(shown)
            const folded = closed.has(folder.id)
            return (
              <li key={folder.id} className="bw-folder">
                <div
                  className={over === folder.id ? 'bw-folder-head over' : 'bw-folder-head'}
                  onDragOver={(event) => {
                    if (!dragging) return
                    event.preventDefault()
                    setOver(folder.id)
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(event) => {
                    event.stopPropagation()
                    drop(event, folder.id)
                  }}
                >
                  <button
                    type="button"
                    className="bw-folder-toggle"
                    aria-expanded={!folded}
                    onClick={() => {
                      const next = new Set(closed)
                      if (folded) next.delete(folder.id)
                      else next.add(folder.id)
                      setClosed(next)
                    }}
                  >
                    <Icon name={folded ? 'chevron-right' : 'chevron-down'} size={14} />
                    <Icon name="folder" size={15} />
                    <bdi className="bw-note-title">{folder.title}</bdi>
                    <span className="bw-count">{inside.length}</span>
                  </button>
                  <button
                    type="button"
                    className="bw-folder-delete"
                    aria-label={t('bible.deleteFolder', { name: folder.title })}
                    onClick={() => setDeleting(folder)}
                  >
                    <Icon name="trash-2" size={14} />
                  </button>
                </div>
                {!folded && visible.length > 0 && <ul className="bw-folder-notes">{visible.map(row)}</ul>}
              </li>
            )
          })}
        </ul>
        <Backlinks projectId={entry.projectId} noteId={entry.id} ownerId={entry.id} />
      </aside>
      <div className="bw-notes-main">
        {!document && (
          <div className="bw-empty">
            <Icon name="notebook-pen" size={36} />
            <p>{t('bible.pickNote')}</p>
          </div>
        )}
        {document && (
          <div className="bw-editor-pane" key={`${document.id}:${revision}`}>
            <input
              type="text"
              className="bw-note-title-input"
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
            <div className="bw-note-meta">
              {document.ownerId === entry.id && (
                <>
                <select
                  aria-label={t('bible.folder')}
                  value={document.folderId ?? ''}
                  onChange={(event) => void moveNote(document.id, event.target.value || null)}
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
                </>
              )}
              <Button size="sm" onClick={() => void removeSelected()}>
                {t('bible.removeFromProfile')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleting(notes?.find((note) => note.id === document.id) ?? null)}
              >
                <Icon name="trash-2" size={14} />
                {t('common.delete')}
              </Button>
            </div>
            <NoteEditor
              note={document}
              direction={direction}
              targets={targets}
              onSaved={() => void refresh()}
              onOpen={open}
            />
            <Backlinks
              projectId={entry.projectId}
              noteId={document.id}
              ownerId={entry.id}
            />
          </div>
        )}
        {document && (
          <div className="note-status">
            <SaveIndicator saveKey={noteKey(document.id)} />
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
            await Promise.all(gone.map((id) => flushSave(noteKey(id))))
            const left = await trackSave(getApi().notes.delete(deleting.id))
            discardSaves(gone)
            setNotes(left.filter((note) => note.filedUnder.includes(entry.id)))
            if (selectedId && gone.includes(selectedId)) setSelectedId(null)
            setDeleting(null)
            void refresh()
          }}
        >
          <p>
            {t(
              deleting.typeKey === 'folder'
                ? 'bible.deleteFolderBody'
                : deleting.ownerId !== entry.id || deleting.filedUnder.length > 1
                  ? 'notebook.deleteBody'
                  : 'bible.deleteNoteBody'
            )}
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
