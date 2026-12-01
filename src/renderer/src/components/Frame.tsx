import type { Language } from '@shared/types'
import { Fragment, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useSettingsStore } from '../state/settingsStore'
import { Dialog } from './Dialog'
import { Icon } from './Icon'

export interface Crumb {
  label: string
  to?: string
}

const APP_NAME = 'TheWriter'

const OTHER_LANGUAGE: Record<Language, { value: Language; name: string; short: string }> = {
  en: { value: 'ar', name: 'العربية', short: 'ع' },
  ar: { value: 'en', name: 'English', short: 'EN' }
}

function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  const { t } = useTranslation()
  return (
    <nav className="breadcrumb" aria-label={t('frame.breadcrumb')}>
      <ol>
        {crumbs.map((crumb, index) => (
          <Fragment key={index}>
            <li>
              {crumb.to ? (
                <Link to={crumb.to}>
                  <bdi>{crumb.label}</bdi>
                </Link>
              ) : (
                <span aria-current="page">
                  <bdi>{crumb.label}</bdi>
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  )
}

function Controls({ actions }: { actions: ReactNode }) {
  const { t } = useTranslation()
  const settings = useSettingsStore((state) => state.settings)
  const update = useSettingsStore((state) => state.update)
  const other = OTHER_LANGUAGE[settings?.language ?? 'en']

  function switchTheme() {
    const showing = document.documentElement.getAttribute('data-theme')
    void update({ theme: showing === 'dark' ? 'light' : 'dark' }).catch(() => undefined)
  }

  return (
    <div className="header-actions">
      {actions}
      <button
        type="button"
        className="quiet"
        lang={other.value}
        aria-label={other.name}
        disabled={!settings}
        onClick={() => void update({ language: other.value }).catch(() => undefined)}
      >
        {other.short}
      </button>
      <button
        type="button"
        className="quiet"
        aria-label={t('frame.theme')}
        disabled={!settings}
        onClick={switchTheme}
      >
        <Icon name="moon" size={17} />
      </button>
    </div>
  )
}

export function Frame(props: {
  crumbs: Crumb[]
  menu(close: () => void): ReactNode
  actions?: ReactNode
  hideChrome?: boolean
  bodyClassName?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)

  return (
    <div className="frame">
      {!props.hideChrome && (
        <header className="app-header">
          <button
            type="button"
            ref={opener}
            className="quiet"
            aria-label={t('frame.menu')}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" size={18} />
          </button>
          {props.crumbs.length > 0 ? (
            <Breadcrumb crumbs={props.crumbs} />
          ) : (
            <span className="app-name">{APP_NAME}</span>
          )}
          <Controls actions={props.actions} />
        </header>
      )}
      <main className={['frame-body', props.bodyClassName].filter(Boolean).join(' ')}>
        {props.children}
      </main>
      {open && (
        <Dialog variant="drawer" title={t('frame.menuTitle')} onClose={close}>
          <div className="drawer-header">
            <span aria-hidden="true">{t('frame.menuTitle')}</span>
            <button
              type="button"
              className="quiet"
              data-autofocus
              aria-label={t('frame.closeMenu')}
              onClick={close}
            >
              <Icon name="x" size={16} />
            </button>
          </div>
          <div className="drawer-body">{props.menu(close)}</div>
        </Dialog>
      )}
    </div>
  )
}
