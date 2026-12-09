import type { BibleType } from '@shared/types'
import { useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

export type ProfileTab = 'overview' | 'notes' | 'graph' | 'timeline' | 'images'

export const PROFILE_TABS: Record<BibleType, ProfileTab[]> = {
  character: ['overview', 'notes', 'graph', 'timeline', 'images'],
  location: ['overview', 'notes', 'graph', 'images'],
  term: ['overview', 'notes', 'graph', 'images']
}

export function useProfileTab(type: BibleType): [ProfileTab, (tab: ProfileTab) => void] {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab') as ProfileTab | null
  const tabs = PROFILE_TABS[type]
  const active = asked && tabs.includes(asked) ? asked : 'overview'
  const select = (tab: ProfileTab) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        next.set('tab', tab)
        return next
      },
      { replace: true }
    )
  return [active, select]
}

export const tabId = (tab: ProfileTab) => `profile-tab-${tab}`
export const panelId = (tab: ProfileTab) => `profile-panel-${tab}`

export function ProfileTabs({
  type,
  active,
  onSelect
}: {
  type: BibleType
  active: ProfileTab
  onSelect(tab: ProfileTab): void
}) {
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  const tabs = PROFILE_TABS[type]

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1
    const jump = event.key === 'Home' ? -tabs.length : event.key === 'End' ? tabs.length : 0
    if (!step && !jump) return
    event.preventDefault()
    const index = tabs.indexOf(active)
    const next = jump
      ? jump < 0
        ? 0
        : tabs.length - 1
      : (index + step * direction + tabs.length) % tabs.length
    onSelect(tabs[next])
    list.current?.querySelector<HTMLElement>(`#${tabId(tabs[next])}`)?.focus()
  }

  return (
    <div
      ref={list}
      role="tablist"
      className="profile-tabs"
      aria-label={t('bible.views')}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={tabId(tab)}
          aria-selected={tab === active}
          aria-controls={tab === active ? panelId(tab) : undefined}
          tabIndex={tab === active ? 0 : -1}
          onClick={() => onSelect(tab)}
        >
          {t(`bible.view.${tab}`)}
        </button>
      ))}
    </div>
  )
}
