import type {
  BibleEntry,
  DocNode,
  LinkTarget,
  NoteDocument,
  NoteEntry,
  NotesGraph
} from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { getApi } from '../../api'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { discardSaves, flushSave, pendingValue } from '../../state/autosave'
import { trackSave } from '../../state/flush'
import { useProjectsStore } from '../../state/projectsStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { Backlinks } from '../bible/Backlinks'
import { ForceGraph, type GraphControls } from '../bible/ForceGraph'
import { NoteEditor, noteKey } from '../bible/NoteEditor'
import { moduleLabel } from '../label'
import { SaveIndicator } from '../manuscript/SaveIndicator'
import { FilingBar } from './FilingBar'
import { VaultImport } from './VaultImport'

const SEARCH_DELAY = 150

const LIST_KEY = 'notes.list'

function storedListShown(): boolean {
  try {
    return localStorage.getItem(LIST_KEY) !== 'hidden'
  } catch {
    return true
  }
}

function storeListShown(shown: boolean) {
  try {
    localStorage.setItem(LIST_KEY, shown ? 'shown' : 'hidden')
  } catch {
    return
  }
}

function useNotebook(projectId: string) {
  const [notes, setNotes] = useState<NoteEntry[] | null>(null)
  const [targets, setTargets] = useState<LinkTarget[]>([])
  const [profiles, setProfiles] = useState<BibleEntry[]>([])
  const [failure, setFailure] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [list, linkables, entries] = await Promise.all([
        getApi().notes.general(projectId),
        getApi().notes.linkables(projectId),
        getApi().bible.list(projectId)
      ])
      setNotes(list)
      setTargets(linkables)
      setProfiles(entries)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [projectId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { notes, targets, profiles, failure, setFailure, refresh }
}

function useSearch(projectId: string, query: string, notes: NoteEntry[] | null) {
  const [found, setFound] = useState<Set<string> | null>(null)
  useEffect(() => {
    const wanted = query.trim()
    if (!wanted) {
      setFound(null)
      return undefined
    }
    let current = true
    const timer = window.setTimeout(() => {
      getApi()
        .notes.search(projectId, wanted)
        .then(
          (ids) => current && setFound(new Set(ids)),
          () => undefined
        )
    }, SEARCH_DELAY)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [projectId, query, notes])
  return found
}

function folderChoices(folders: NoteEntry[]) {
  const choices: { id: string; label: string }[] = []
  const walk = (parent: string | null, path: string) => {
    for (const folder of folders.filter((entry) => entry.folderId === parent)) {
      const label = path ? `${path} / ${folder.title}` : folder.title
      choices.push({ id: folder.id, label })
      walk(folder.id, label)
    }
  }
  walk(null, '')
  return choices
}

export function NotebookModule({ projectId, itemId }: { projectId: string; itemId?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { notes, targets, profiles, failure, setFailure, refresh } = useNotebook(projectId)
  const entry = useWorkspaceStore((state) =>
    state.projectId === projectId
      ? state.layout?.modules.find((candidate) => candidate.moduleId === 'notebook')
      : undefined
  )
  const direction = useProjectsStore((state) =>
    state.projects.find((project) => project.id === projectId)?.language === 'ar' ? 'rtl' : 'ltr'
  )
  const [document, setDocument] = useState<NoteDocument | null>(null)
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [tag, setTag] = useState('')
  const [graphShown, setGraphShown] = useState(false)
  const [graph, setGraph] = useState<NotesGraph | null>(null)
  const [folderName, setFolderName] = useState<string | null>(null)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState<NoteEntry | null>(null)
  const [revision, setRevision] = useState(0)
  const found = useSearch(projectId, query, notes)
  const selectedId = itemId ?? null
  const [listShown, setListShownState] = useState(storedListShown)
  const setListShown = (shown: boolean) => {
    setListShownState(shown)
    storeListShown(shown)
  }
  const [trail, setTrail] = useState<string[]>([])
  const controls = useRef<GraphControls>(null)
  const previous = useRef(selectedId)
  const returning = useRef(false)
  const revealed = useRef<string | null>(null)

  useEffect(() => {
    const from = previous.current
    previous.current = selectedId
    if (from === selectedId) return
    if (returning.current) returning.current = false
    else if (from && selectedId) setTrail((now) => [...now.slice(-49), from])
  }, [selectedId])

  useEffect(() => {
    if (!notes || !selectedId || revealed.current === selectedId) return
    revealed.current = selectedId
    const holds = new Map(notes.map((note) => [note.id, note.folderId]))
    setClosed((now) => {
      const next = new Set(now)
      for (let at = holds.get(selectedId); at; at = holds.get(at)) next.delete(at)
      return next
    })
  }, [notes, selectedId])

  const select = useCallback(
    (id: string | null) => {
      setGraphShown(false)
      void navigate(`/project/${projectId}/notebook${id ? `/${id}` : ''}`)
    },
    [navigate, projectId]
  )

  const load = useCallback(
    async (id: string) => {
      await flushSave(noteKey(id)).catch(() => undefined)
      const stored = await getApi().notes.get(id)
      const unsaved = pendingValue<DocumentNode>(noteKey(id))
      return unsaved ? { ...stored, body: unsaved.toJSON() as DocNode } : stored
    },
    []
  )

  useEffect(() => {
    if (!selectedId) {
      setDocument(null)
      return undefined
    }
    let current = true
    load(selectedId).then(
      (loaded) => {
        if (!current) return
        setDocument(loaded)
        setTitle(loaded.title)
      },
      (error: unknown) => {
        if (!current) return
        setFailure(errorKey(error))
        select(null)
      }
    )
    return () => {
      current = false
    }
  }, [selectedId, load, select, setFailure])

  useEffect(() => {
    if (!graphShown) return undefined
    let current = true
    getApi()
      .notes.graph(projectId)
      .then(
        (loaded) => current && setGraph(loaded),
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [graphShown, projectId, setFailure])

  async function act(action: () => Promise<unknown>) {
    setFailure(null)
    try {
      await trackSave(action())
      await refresh()
      if (selectedId) {
        const now = await getApi().notes.get(selectedId)
        setDocument((shown) =>
          shown?.id === now.id ? { ...now, body: shown.body } : shown
        )
      }
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  async function reload() {
    await refresh()
    if (!selectedId) return
    try {
      const loaded = await load(selectedId)
      setDocument(loaded)
      setTitle(loaded.title)
      setRevision((value) => value + 1)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  async function createNote() {
    setFailure(null)
    try {
      const made = await trackSave(
        getApi().notes.createGeneral(projectId, {
          typeKey: 'note',
          folderId: null,
          title: t('bible.untitledNote')
        })
      )
      setQuery('')
      setFilter('all')
      setTag('')
      await refresh()
      select(made.id)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  function addFolder(event: FormEvent) {
    event.preventDefault()
    const name = (folderName ?? '').trim()
    if (name === '') return
    setFolderName(null)
    void act(() =>
      getApi().notes.createGeneral(projectId, { typeKey: 'folder', folderId: null, title: name })
    )
  }

  async function rename() {
    if (!document) return
    const next = title.trim()
    if (next === document.title || next === '') {
      setTitle(document.title)
      return
    }
    await act(() => getApi().notes.rename(document.id, next))
  }

  function open(id: string) {
    const target = targets.find((candidate) => candidate.id === id)
    if (!target) setFailure('bible.linkMissing')
    else if (target.typeKey === 'note') select(id)
    else void navigate(`/project/${projectId}/bible/${id}`)
  }

  const reachable = (id: string) =>
    id !== selectedId && (notes?.some((note) => note.id === id) ?? false)

  function goBack() {
    const at = trail.findLastIndex(reachable)
    if (at < 0) return
    returning.current = true
    setTrail(trail.slice(0, at))
    select(trail[at])
  }

  const all = notes ?? []
  const canGoBack = trail.some(reachable)
  const folders = all.filter((note) => note.typeKey === 'folder')
  const pages = all.filter((note) => note.typeKey === 'note')
  const allTags = [...new Set(pages.flatMap((note) => note.tags))].sort((a, b) => a.localeCompare(b))
  const filtering = filter !== 'all' || tag !== '' || found !== null
  const shown = pages.filter(
    (note) =>
      (filter === 'all' ||
        (filter === 'none' ? note.filedUnder.length === 0 : note.filedUnder.includes(filter))) &&
      (tag === '' || note.tags.includes(tag)) &&
      (found === null || found.has(note.id))
  )
  const filedProfiles = profiles.filter((profile) =>
    pages.some((note) => note.filedUnder.includes(profile.id))
  )
  const names = (note: NoteEntry) =>
    note.filedUnder
      .flatMap((id) => profiles.find((profile) => profile.id === id)?.title ?? [])
      .join(' · ')

  function row(note: NoteEntry) {
    return (
      <li key={note.id} className={note.id === selectedId ? 'bw-note active' : 'bw-note'}>
        <button
          type="button"
          className="bw-note-open"
          aria-label={note.title}
          aria-current={note.id === selectedId ? 'true' : undefined}
          onClick={() => select(note.id)}
        >
          <Icon name="file-text" size={15} />
          <bdi className="bw-note-title">{note.title}</bdi>
        </button>
        {note.filedUnder.length > 0 && (
          <span className="nb-filed muted">
            <bdi>{names(note)}</bdi>
          </span>
        )}
      </li>
    )
  }

  function branch(parent: string | null) {
    return (
      <>
        {folders
          .filter((folder) => folder.folderId === parent)
          .map((folder) => {
            const folded = closed.has(folder.id)
            return (
              <li key={folder.id} className="bw-folder nb-folder">
                <div className="bw-folder-head">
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
                {!folded && <ul className="bw-folder-notes">{branch(folder.id)}</ul>}
              </li>
            )
          })}
        {pages.filter((note) => note.folderId === parent).map(row)}
      </>
    )
  }

  const heading = entry ? moduleLabel(entry, t) : t('module.notebook.title')

  return (
    <section className="module notebook web-scope bw-root">
      <header className="bw-head">
        <div className="bw-head-title">
          <Icon name="notebook-pen" size={22} />
          <h1>
            <bdi>{heading}</bdi>
          </h1>
          <span className="bw-count">{pages.length}</span>
        </div>
        <div className="bw-head-actions">
          <Button
            icon
            aria-label={t('notebook.back')}
            title={t('notebook.back')}
            disabled={!canGoBack}
            onClick={goBack}
          >
            <Icon name="arrow-left" size={16} />
          </Button>
          {graphShown && (
            <>
              <Button
                icon
                aria-label={t('bible.zoomOut')}
                onClick={() => controls.current?.zoomBy(1 / 1.35)}
              >
                <Icon name="zoom-out" size={16} />
              </Button>
              <Button
                icon
                aria-label={t('bible.zoomReset')}
                onClick={() => controls.current?.reset()}
              >
                <Icon name="maximize" size={16} />
              </Button>
              <Button
                icon
                aria-label={t('bible.zoomIn')}
                onClick={() => controls.current?.zoomBy(1.35)}
              >
                <Icon name="zoom-in" size={16} />
              </Button>
            </>
          )}
          <VaultImport projectId={projectId} onDone={() => void reload()} />
          <Button size="sm" aria-pressed={graphShown} onClick={() => setGraphShown(!graphShown)}>
            <Icon name="network" size={14} />
            {t('notebook.graph')}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setListShown(true)
              setFolderName('')
            }}
          >
            <Icon name="folder-plus" size={14} />
            {t('bible.newFolder')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => void createNote()}>
            <Icon name="plus" size={14} />
            {t('notebook.newNote')}
          </Button>
        </div>
      </header>
      {failure && (
        <p className="bw-error" role="alert">
          {t(failure)}
        </p>
      )}
      <div className={listShown ? 'bw-notes' : 'bw-notes focused'}>
        {!listShown && (
          <div className="bw-list-rail">
            <Button
              icon
              aria-label={t('notebook.showList')}
              title={t('notebook.showList')}
              onClick={() => setListShown(true)}
            >
              <Icon name="chevron-right" size={16} className="flip" />
            </Button>
          </div>
        )}
        <aside className="bw-notes-side" aria-label={t('notebook.list')} hidden={!listShown}>
          <Button
            icon
            className="bw-collapse"
            aria-label={t('notebook.hideList')}
            title={t('notebook.hideList')}
            onClick={() => setListShown(false)}
          >
            <Icon name="chevron-left" size={16} className="flip" />
          </Button>
          {folderName !== null && (
            <form className="bw-folder-form" onSubmit={addFolder}>
              <input
                type="text"
                dir="auto"
                autoFocus
                aria-label={t('bible.folderName')}
                maxLength={200}
                value={folderName}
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
              dir="auto"
              aria-label={t('notebook.search')}
              placeholder={t('notebook.search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            aria-label={t('notebook.filter')}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">{t('notebook.all')}</option>
            <option value="none">{t('notebook.uncategorised')}</option>
            {filedProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.title}
              </option>
            ))}
          </select>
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
          {notes && pages.length === 0 && <p className="muted">{t('bible.noNotes')}</p>}
          {filtering && pages.length > 0 && shown.length === 0 && (
            <p className="muted">{t('notebook.noMatch')}</p>
          )}
          <ul className="bw-note-list" aria-label={t('notebook.list')}>
            {filtering ? shown.map(row) : branch(null)}
          </ul>
        </aside>
        <div className="bw-notes-main">
          {graphShown && (
            <div className="bible-graph bw-graph nb-graph">
              {graph && (
                <ForceGraph
                  nodes={graph.nodes}
                  edges={graph.edges.map((edge) => ({
                    key: `${edge.filed ? 'f' : 'l'}:${edge.source}>${edge.target}`,
                    source: edge.source,
                    target: edge.target,
                    label: '',
                    relation: edge.filed
                  }))}
                  label={t('notebook.graph')}
                  controls={controls}
                  fit
                  onOpen={open}
                />
              )}
            </div>
          )}
          {!document && !graphShown && (
            <div className="bw-empty">
              <Icon name="notebook-pen" size={36} />
              <p>{t('bible.pickNote')}</p>
            </div>
          )}
          {document && (
            <div
              className="bw-editor-pane"
              key={`${document.id}:${revision}`}
              hidden={graphShown}
            >
              <input
                type="text"
                dir="auto"
                className="bw-note-title-input"
                aria-label={t('bible.noteTitle')}
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={() => void rename()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') setTitle(document.title)
                }}
              />
              <div className="nb-properties">
                <FilingBar
                  note={document}
                  profiles={profiles}
                  onFile={(profileId) =>
                    void act(() => getApi().notes.file(document.id, profileId))
                  }
                  onUnfile={(profileId) =>
                    void act(() => getApi().notes.unfile(document.id, profileId))
                  }
                  onCreate={(typeKey, name) =>
                    void act(async () => {
                      const made = await getApi().bible.create(projectId, {
                        typeKey,
                        title: name,
                        parentId: null
                      })
                      await getApi().notes.file(document.id, made.id)
                    })
                  }
                />
                <div className="bw-note-meta">
                  <select
                    aria-label={t('bible.folder')}
                    value={all.find((note) => note.id === document.id)?.folderId ?? ''}
                    onChange={(event) =>
                      void act(() =>
                        getApi().notes.place(document.id, event.target.value || null)
                      )
                    }
                  >
                    <option value="">{t('bible.noFolder')}</option>
                    {folderChoices(folders).map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setDeleting(all.find((note) => note.id === document.id) ?? null)}
                  >
                    <Icon name="trash-2" size={14} />
                    {t('common.delete')}
                  </Button>
                </div>
              </div>
              <NoteEditor
                note={document}
                direction={direction}
                targets={targets}
                onSaved={() => void refresh()}
                onOpen={open}
              />
              <Backlinks projectId={projectId} noteId={document.id} ownerId={null} />
            </div>
          )}
          {document && !graphShown && (
            <div className="note-status">
              <SaveIndicator saveKey={noteKey(document.id)} />
            </div>
          )}
        </div>
      </div>
      {deleting && (
        <ConfirmDialog
          title={t('bible.deleteNoteHeading', { name: deleting.title })}
          confirmLabel={t('bible.deleteNoteConfirm')}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            await trackSave(getApi().notes.delete(deleting.id))
            discardSaves([deleting.id])
            setDeleting(null)
            if (selectedId === deleting.id) {
              setDocument(null)
              select(null)
            }
            await refresh()
          }}
        >
          <p>
            {t(
              deleting.typeKey === 'folder'
                ? 'notebook.deleteFolderBody'
                : 'notebook.deleteBody'
            )}
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
