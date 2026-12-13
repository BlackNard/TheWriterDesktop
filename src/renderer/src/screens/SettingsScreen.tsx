import type { Language, ThemeSetting } from '@shared/types'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Frame } from '../components/Frame'
import { Icon } from '../components/Icon'
import { Link } from 'react-router'
import { useRefocus } from '../components/useRefocus'
import { useSingleFlight } from '../components/useSingleFlight'
import { BackupSettings } from '../settings/BackupSettings'
import { UpdateSettings } from '../settings/UpdateSettings'
import { WriterSettings } from '../settings/WriterSettings'
import { useSettingsStore } from '../state/settingsStore'

const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' }
]

const THEMES: { value: ThemeSetting; labelKey: string }[] = [
  { value: 'system', labelKey: 'settings.themeSystem' },
  { value: 'light', labelKey: 'settings.themeLight' },
  { value: 'dark', labelKey: 'settings.themeDark' }
]

function SettingSelect(props: {
  label: string
  value: string | undefined
  options: { value: string; label: string }[]
  onSelect(value: string): Promise<void>
}) {
  const { t } = useTranslation()
  const request = useSingleFlight()
  const select = useRef<HTMLSelectElement>(null)
  const refocus = useRefocus(request.busy, select)
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <select
        id={id}
        ref={select}
        value={props.value ?? ''}
        disabled={props.value === undefined || request.busy}
        onChange={(event) => {
          const { value } = event.target
          refocus()
          void request.run(() => props.onSelect(value))
        }}
      >
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {request.failure && (
        <p className="error" role="alert">
          {t('settings.saveFailed')} {t(request.failure)}
        </p>
      )}
    </div>
  )
}

export function SettingsScreen() {
  const { t } = useTranslation()
  const settings = useSettingsStore((state) => state.settings)
  const update = useSettingsStore((state) => state.update)

  return (
    <Frame
      crumbs={[{ label: t('library.title'), to: '/' }, { label: t('settings.title') }]}
      menu={(close) => (
        <nav aria-label={t('frame.menu')}>
          <ul className="nav-list">
            <li>
              <Link className="nav-link" to="/" onClick={close}>
                <Icon name="book-open" size={18} />
                {t('library.title')}
              </Link>
            </li>
          </ul>
        </nav>
      )}
    >
    <div className="screen">
      <header className="screen-header">
        <h1>{t('settings.title')}</h1>
      </header>
      <WriterSettings />
      <SettingSelect
        label={t('settings.language')}
        value={settings?.language}
        options={LANGUAGES}
        onSelect={(value) => update({ language: value as Language })}
      />
      <SettingSelect
        label={t('settings.theme')}
        value={settings?.theme}
        options={THEMES.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
        onSelect={(value) => update({ theme: value as ThemeSetting })}
      />
      <BackupSettings />
      <UpdateSettings />
    </div>
    </Frame>
  )
}
