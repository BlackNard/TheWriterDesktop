import { answeredCount, PROFILE_FIELDS, PROFILE_LIMITS, QUESTIONS } from '@shared/profiles'
import type { BibleEntry, BibleProfile } from '@shared/types'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { DirectionSwitch } from '../manuscript/DirectionSwitch'
import { SaveIndicator } from '../manuscript/SaveIndicator'
import { BibleGraphView } from './BibleGraphView'
import { AppearsIn, Relationships } from './ConnectionsSection'
import { NotesSection } from './NotesSection'
import { PicturesSection } from './PicturesSection'
import { TagsSection } from './TagsSection'
import { panelId, ProfileTabs, tabId, useProfileTab } from './ProfileTabs'
import { profileKey, useProfile } from './useProfile'
import { useBibleStore } from '../../state/bibleStore'

function Overview(props: { profile: BibleProfile; onChange(name: string, value: string): void }) {
  const { t } = useTranslation()
  const { profile } = props
  const headingId = useId()
  return (
    <section className="profile-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('bible.overview')}</h2>
      <div className="profile-fields">
        {PROFILE_FIELDS[profile.typeKey].map((field) => {
          const label = t(`bible.field.${profile.typeKey}.${field.key}`)
          const value = profile.fields[field.key] ?? ''
          return (
            <label key={field.key} className={field.long ? 'field field-long' : 'field'}>
              <span>{label}</span>
              {field.long ? (
                <textarea
                  rows={3}
                  dir={profile.direction}
                  value={value}
                  maxLength={PROFILE_LIMITS.long}
                  onChange={(event) => props.onChange(field.key, event.target.value)}
                />
              ) : (
                <input
                  type="text"
                  dir={profile.direction}
                  value={value}
                  maxLength={PROFILE_LIMITS.short}
                  onChange={(event) => props.onChange(field.key, event.target.value)}
                />
              )}
            </label>
          )
        })}
      </div>
    </section>
  )
}

function Questionnaire(props: {
  profile: BibleProfile
  onChange(name: string, value: string): void
}) {
  const { t } = useTranslation()
  const { profile } = props
  const questions = QUESTIONS[profile.typeKey]
  if (questions.length === 0) return null
  return (
    <details className="profile-section questionnaire">
      <summary>
        <span className="section-title">{t('bible.questionnaire')}</span>{' '}
        <span className="muted">
          {t('bible.answered', {
            done: answeredCount(profile.typeKey, profile.answers),
            total: questions.length
          })}
        </span>
      </summary>
      {questions.map((key) => (
        <label key={key} className="field">
          <span>{t(`bible.question.${profile.typeKey}.${key}`)}</span>
          <textarea
            rows={2}
            dir={profile.direction}
            value={profile.answers[key] ?? ''}
            maxLength={PROFILE_LIMITS.answer}
            onChange={(event) => props.onChange(key, event.target.value)}
          />
        </label>
      ))}
    </details>
  )
}

function GraphTab({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const entries = useBibleStore((state) => state.entries) ?? []
  return (
    <>
      <Relationships entry={entry} entries={entries} />
      {entry.typeKey !== 'character' && <AppearsIn entry={entry} />}
      <p className="profile-maps">
        <Link to={`/project/${entry.projectId}/bible/map`}>{t('bible.openMap')}</Link>{' '}
        <Link to={`/project/${entry.projectId}/bible/graph`}>{t('bible.openGraph')}</Link>
      </p>
      <BibleGraphView
        projectId={entry.projectId}
        mode={entry.typeKey === 'character' ? 'map' : 'graph'}
        entries={entries}
      />
    </>
  )
}

export function ProfileBody({ entry }: { entry: BibleEntry }) {
  const { t } = useTranslation()
  const { profile, failure, reload, setField, setAnswer, setDirection } = useProfile(entry.id)
  const [tab, selectTab] = useProfileTab(entry.typeKey)

  if (failure) {
    return (
      <ErrorBanner
        titleKey="bible.profileFailed"
        reasonKey={failure}
        onRetry={() => void reload()}
      />
    )
  }
  if (!profile) return <p role="status">{t('common.loading')}</p>

  return (
    <div className="profile-body">
      <div className="profile-bar">
        <ProfileTabs type={entry.typeKey} active={tab} onSelect={selectTab} />
        <div className="profile-tools">
          <DirectionSwitch value={profile.direction} onChange={(next) => void setDirection(next)} />
          <SaveIndicator saveKey={profileKey(entry.id)} />
        </div>
      </div>
      <div
        role="tabpanel"
        id={panelId(tab)}
        aria-labelledby={tabId(tab)}
        className="profile-panel"
        tabIndex={0}
      >
        {tab === 'overview' && (
          <>
            <Overview profile={profile} onChange={setField} />
            <TagsSection entry={entry} />
            <Questionnaire profile={profile} onChange={setAnswer} />
          </>
        )}
        {tab === 'notes' && <NotesSection entry={entry} direction={profile.direction} />}
        {tab === 'graph' && <GraphTab entry={entry} />}
        {tab === 'timeline' && <AppearsIn entry={entry} />}
        {tab === 'images' && <PicturesSection entry={entry} />}
      </div>
    </div>
  )
}
