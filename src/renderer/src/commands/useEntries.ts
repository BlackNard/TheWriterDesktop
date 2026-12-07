import { chaptersOf, eventsOf } from '@shared/outline'
import type { BibleEntry, ManuscriptItem, Project } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { moduleLabel } from '../modules/label'
import { summary } from '../modules/scenario/planNotes'
import { switchLanguage, switchTheme } from '../state/appearance'
import { useBibleStore } from '../state/bibleStore'
import { useCommands } from '../state/commandStore'
import type { Entry } from './search'
import { scenesOf, useActions } from './useActions'

interface Lists {
  projects: Project[]
  items: ManuscriptItem[]
  profiles: BibleEntry[]
  failed: boolean
}

function useLists(projectId: string | undefined): Lists {
  const [lists, setLists] = useState<Lists>({ projects: [], items: [], profiles: [], failed: false })
  useEffect(() => {
    let current = true
    const take = (patch: Partial<Lists>) => {
      if (current) setLists((now) => ({ ...now, ...patch }))
    }
    const fail = () => take({ failed: true })
    void getApi()
      .projects.list()
      .then((projects) => take({ projects }), fail)
    if (projectId) {
      void getApi()
        .manuscript.list(projectId)
        .then((items) => take({ items }), fail)
      void getApi()
        .bible.list(projectId)
        .then((profiles) => take({ profiles }), fail)
    }
    return () => {
      current = false
    }
  }, [projectId])
  return lists
}

export function useEntries(): { entries: Entry[]; failed: boolean } {
  const { t, i18n } = useTranslation()
  const show = useCommands((state) => state.show)
  const { projectId, base, pages, has, go, add } = useActions()
  const lists = useLists(projectId)
  const kept = useBibleStore((state) => (state.projectId === projectId ? state.entries : null))
  const { projects, items, failed } = lists
  const profiles = kept ?? lists.profiles

  const entry = (id: string, kind: string, label: string, run: Entry['run']): Entry => ({
    id,
    kind: t(`palette.kind.${kind}`),
    label,
    run
  })
  const action = (id: string, label: string, run: Entry['run']) => entry(id, 'action', label, run)

  const entries: Entry[] = pages.map((page) =>
    entry(`page:${page.moduleId}`, 'page', moduleLabel(page, t), () =>
      go(`${base}/${page.moduleId}`)
    )
  )

  if (has('manuscript')) {
    entries.push(
      action('newChapter', t('palette.newChapter'), () => add('chapter')),
      action('book', t('book.open'), () => go(`${base}/manuscript/book`)),
      action('free', t('free.open'), () => go(`${base}/manuscript/free`, { write: true }))
    )
  }
  if (has('plot')) {
    entries.push(
      action('newScene', t('palette.newScene'), () => add('scene')),
      action('newEvent', t('palette.newEvent'), () => add('event'))
    )
  }

  entries.push(
    action('library', t('palette.goLibrary'), () => go('/')),
    action('newProject', t('library.newProject'), () => show('newProject')),
    action('capture', t('capture.title'), () => show('capture')),
    action('settings', t('palette.goSettings'), () => go('/settings')),
    action('theme', t('frame.theme'), switchTheme),
    action('language', t('palette.language'), switchLanguage),
    action('help', t('shortcuts.title'), () => show('help'))
  )

  if (has('manuscript')) {
    entries.push(
      ...chaptersOf(items).map((chapter, index) =>
        entry(
          chapter.id,
          'chapter',
          `${(index + 1).toLocaleString(i18n.language)}. ${chapter.title}`,
          () => go(`${base}/manuscript/${chapter.id}`, { write: true })
        )
      )
    )
  }

  if (has('bible')) {
    entries.push(
      ...profiles.map((profile) =>
        entry(profile.id, profile.typeKey, profile.title, () => go(`${base}/bible/${profile.id}`))
      )
    )
  }

  if (has('plot')) {
    const cards = [
      { kind: 'scene', view: 'scenes', list: scenesOf(items) },
      { kind: 'event', view: 'events', list: eventsOf(items) }
    ]
    for (const { kind, view, list } of cards) {
      entries.push(
        ...list.map((card, index) =>
          entry(card.id, kind, summary(card) || t(`${view}.card`, { number: index + 1 }), () =>
            go(`${base}/plot/${view}`, { card: { id: card.id, fresh: false } })
          )
        )
      )
    }
  }

  entries.push(
    ...projects
      .filter((project) => project.id !== projectId)
      .map((project) =>
        entry(project.id, 'project', project.title, () => go(`/project/${project.id}`))
      )
  )

  return { entries, failed }
}
