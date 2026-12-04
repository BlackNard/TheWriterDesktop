import { chaptersOf, childrenOf, eventsOf, sequenceOf } from '@shared/outline'
import type { ManuscriptItem, ModuleId } from '@shared/types'
import { visibleModules } from '@shared/workspace'
import { useTranslation } from 'react-i18next'
import { useMatch, useNavigate } from 'react-router'
import { useManuscriptStore } from '../state/manuscriptStore'
import { useWorkspaceStore } from '../state/workspaceStore'
import type { Arrival } from './arrival'

export function scenesOf(items: ManuscriptItem[]): ManuscriptItem[] {
  return sequenceOf(items).flatMap((item) =>
    item.typeKey === 'scene' ? [item] : childrenOf(items, item.id)
  )
}

const COUNTED = { chapter: chaptersOf, scene: scenesOf, event: eventsOf }

export function useActions() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const projectId = useMatch('/project/:projectId/*')?.params.projectId
  const layout = useWorkspaceStore((state) =>
    state.projectId === projectId ? state.layout : null
  )
  const pages = layout ? visibleModules(layout) : []
  const base = `/project/${projectId}`

  const go = (path: string, arrival?: Arrival) => void navigate(path, { state: arrival })

  async function add(typeKey: keyof typeof COUNTED) {
    await useManuscriptStore.getState().load(projectId!)
    const { items, create } = useManuscriptStore.getState()
    const number = COUNTED[typeKey](items ?? []).length + 1
    const title = t(`manuscript.defaultTitle.${typeKey}`, { number })
    const id = await create({ typeKey, parentId: null, title })
    if (typeKey === 'chapter') go(`${base}/manuscript/${id}`, { write: true })
    else go(`${base}/plot/${typeKey}s`, { card: { id, fresh: true } })
  }

  return {
    projectId,
    base,
    pages,
    has: (moduleId: ModuleId) => pages.some((page) => page.moduleId === moduleId),
    go,
    add
  }
}
