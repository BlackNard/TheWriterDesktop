import type { BibleEntry, BibleType } from '@shared/types'
import { useId, useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { DirectionSwitch } from '../manuscript/DirectionSwitch'
import { SaveIndicator } from '../manuscript/SaveIndicator'
import { Relationships } from './ConnectionsSection'
import { ImagesPanel } from './ImagesPanel'
import { NotesWorkspace } from './NotesWorkspace'
import { OverviewPanel } from './OverviewPanel'
import { ProfileHeader } from './ProfileHeader'
import { TimelinePanel } from './TimelinePanel'
import { useGlide } from './useGlide'
import { profileKey, useProfile } from './useProfile'

export type ProfileTab = 'overview' | 'notes' | 'graph' | 'timeline' | 'images'

const TABS: Record<BibleType, ProfileTab[]> = {
  character: ['overview', 'notes', 'graph', 'timeline', 'images'],
  location: ['overview', 'notes', 'graph', 'images'],
  term: ['overview', 'notes']
}

const TAB_ICONS: Record<ProfileTab, string> = {
  overview: 'user-round',
  notes: 'file-text',
  graph: 'network',
  timeline: 'list',
  images: 'image'
}

export function ProfilePage({ entry, entries }: { entry: BibleEntry; entries: BibleEntry[] }) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const { profile, failure, reload, setField, setAnswer, setDirection } = useProfile(entry.id)
  const idBase = useId()
  const tabs = TABS[entry.typeKey]
  const asked = params.get('tab') as ProfileTab | null
  const tab: ProfileTab = asked && tabs.includes(asked) ? asked : 'overview'
  const tabList = useRef<HTMLDivElement>(null)
  useGlide(tabList, tab)

  function choose(next: ProfileTab) {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next === 'overview') copy.delete('tab')
        else copy.set('tab', next)
        return copy
      },
      { replace: true }
    )
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const rtl = document.documentElement.dir === 'rtl'
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
    const back = rtl ? 'ArrowRight' : 'ArrowLeft'
    const index = tabs.indexOf(tab)
    let next = index
    if (event.key === forward) next = (index + 1) % tabs.length
    else if (event.key === back) next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    choose(tabs[next])
    document.getElementById(`${idBase}-${tabs[next]}`)?.focus()
  }

  return (
    <div className="bw-page bw-profile">
      <Link className="bw-back" to={`/project/${entry.projectId}/bible`}>
        <Icon name="arrow-left" size={16} />
        {t('bible.backToList')}
      </Link>
      <ProfileHeader key={entry.id} entry={entry} entries={entries} />
      <div className="bw-tabbar">
        <div
          ref={tabList}
          role="tablist"
          aria-label={t('bible.views')}
          className="bw-tabs"
          onKeyDown={onKey}
        >
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${idBase}-${id}`}
              aria-selected={tab === id}
              aria-controls={tab === id ? `${idBase}-panel` : undefined}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => choose(id)}
            >
              <Icon name={TAB_ICONS[id]} size={15} />
              {t(`bible.view.${id}`)}
            </button>
          ))}
        </div>
        {profile && (
          <div className="bw-tabbar-tools">
            <DirectionSwitch value={profile.direction} onChange={(next) => void setDirection(next)} />
            <SaveIndicator saveKey={profileKey(entry.id)} />
          </div>
        )}
      </div>
      {failure && (
        <ErrorBanner titleKey="bible.profileFailed" reasonKey={failure} onRetry={() => void reload()} />
      )}
      {!failure && !profile && <p role="status">{t('common.loading')}</p>}
      {profile && (
        <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-${tab}`} tabIndex={0}>
          {tab === 'overview' && (
            <OverviewPanel
              key={entry.id}
              entry={entry}
              profile={profile}
              onField={setField}
              onAnswer={setAnswer}
            />
          )}
          {tab === 'notes' && <NotesWorkspace entry={entry} direction={profile.direction} />}
          {tab === 'graph' && (
            <div className="bw-graph-tab">
              <Relationships entry={entry} entries={entries} />
              <p className="bw-links">
                <Link className="wbtn wbtn-secondary wbtn-md" to={`/project/${entry.projectId}/bible/map`}>
                  <Icon name="users" size={16} />
                  {t('bible.openMap')}
                </Link>
                <Link className="wbtn wbtn-secondary wbtn-md" to={`/project/${entry.projectId}/bible/graph`}>
                  <Icon name="network" size={16} />
                  {t('bible.openGraph')}
                </Link>
              </p>
            </div>
          )}
          {tab === 'timeline' && <TimelinePanel entry={entry} />}
          {tab === 'images' && <ImagesPanel entry={entry} />}
        </div>
      )}
    </div>
  )
}
