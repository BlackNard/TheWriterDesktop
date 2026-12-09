import { answeredCount, PROFILE_FIELDS, PROFILE_LIMITS, QUESTIONS } from '@shared/profiles'
import type { BibleEntry, BibleProfile } from '@shared/types'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { AppearsIn } from './ConnectionsSection'
import { TagsSection } from './TagsSection'

const isBlank = (profile: BibleProfile) =>
  Object.values(profile.fields).every((value) => value.trim() === '') &&
  Object.values(profile.answers).every((value) => value.trim() === '')

function Fields(props: { profile: BibleProfile; onChange(name: string, value: string): void }) {
  const { t } = useTranslation()
  const { profile } = props
  return (
    <div className="bw-fields">
      {PROFILE_FIELDS[profile.typeKey].map((field) => {
        const label = t(`bible.field.${profile.typeKey}.${field.key}`)
        const value = profile.fields[field.key] ?? ''
        return (
          <label key={field.key} className={field.long ? 'bw-field bw-field-long' : 'bw-field'}>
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
  )
}

function Questionnaire(props: { profile: BibleProfile; onChange(name: string, value: string): void }) {
  const { t } = useTranslation()
  const { profile } = props
  const questions = QUESTIONS[profile.typeKey]
  if (questions.length === 0) return null
  return (
    <details className="bw-details questionnaire">
      <summary>
        <span className="bw-summary-title">{t('bible.questionnaire')}</span>{' '}
        <span className="muted">
          {t('bible.answered', {
            done: answeredCount(profile.typeKey, profile.answers),
            total: questions.length
          })}
        </span>
      </summary>
      {questions.map((key) => (
        <label key={key} className="bw-field bw-field-long">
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

function Summary({ entry, profile }: { entry: BibleEntry; profile: BibleProfile }) {
  const { t } = useTranslation()
  const filled = PROFILE_FIELDS[profile.typeKey].filter(
    (field) => (profile.fields[field.key] ?? '').trim() !== ''
  )
  const answered = QUESTIONS[profile.typeKey].filter(
    (key) => (profile.answers[key] ?? '').trim() !== ''
  )
  return (
    <>
      {filled.length === 0 && <p className="muted">{t('bible.nothingYet')}</p>}
      <dl className="bw-summary" dir={profile.direction}>
        {filled.map((field) => (
          <div key={field.key}>
            <dt>{t(`bible.field.${profile.typeKey}.${field.key}`)}</dt>
            <dd>{profile.fields[field.key]}</dd>
          </div>
        ))}
      </dl>
      {entry.tags.length > 0 && (
        <p className="bw-tags" aria-label={t('bible.tags')}>
          {entry.tags.map((tag) => (
            <bdi key={tag} className="bw-tag">
              #{tag}
            </bdi>
          ))}
        </p>
      )}
      {answered.length > 0 && (
        <details className="bw-details">
          <summary>
            <span className="bw-summary-title">{t('bible.questionnaire')}</span>{' '}
            <span className="muted">
              {t('bible.answered', {
                done: answered.length,
                total: QUESTIONS[profile.typeKey].length
              })}
            </span>
          </summary>
          <dl className="bw-summary" dir={profile.direction}>
            {answered.map((key) => (
              <div key={key}>
                <dt>{t(`bible.question.${profile.typeKey}.${key}`)}</dt>
                <dd>{profile.answers[key]}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  )
}

export function OverviewPanel(props: {
  entry: BibleEntry
  profile: BibleProfile
  onField(name: string, value: string): void
  onAnswer(name: string, value: string): void
}) {
  const { t } = useTranslation()
  const { entry, profile } = props
  const [editing, setEditing] = useState(() => isBlank(profile))
  const headingId = useId()

  return (
    <div className="bw-overview">
      <section className={editing ? 'bw-card-panel bw-form' : 'bw-card-panel'} aria-labelledby={headingId}>
        <div className="bw-panel-head">
          <h2 id={headingId}>{t('bible.overview')}</h2>
          {editing ? (
            <Button variant="primary" size="sm" onClick={() => setEditing(false)}>
              <Icon name="check" size={14} />
              {t('bible.done')}
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => setEditing(true)}>
              <Icon name="pencil" size={14} />
              {t('bible.edit')}
            </Button>
          )}
        </div>
        {editing ? (
          <>
            <Fields profile={profile} onChange={props.onField} />
            <TagsSection entry={entry} />
            <Questionnaire profile={profile} onChange={props.onAnswer} />
          </>
        ) : (
          <Summary entry={entry} profile={profile} />
        )}
      </section>
      <div className="bw-card-panel bw-appears">
        <AppearsIn entry={entry} />
      </div>
    </div>
  )
}
