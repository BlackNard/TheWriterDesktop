import { Fragment, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { OTHER_LANGUAGE, switchLanguage, switchTheme } from '../state/appearance'
import { useCommands } from '../state/commandStore'
import { useMusicPanel } from '../state/musicPanel'
import { useSettingsStore } from '../state/settingsStore'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { useKeptFocus } from './useKeptFocus'

export interface Crumb {
  label: string
  to?: string
}

const APP_NAME = 'TheWriter'
const ignore = () => undefined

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
  const show = useCommands((state) => state.show)
  const musicOpen = useMusicPanel((state) => state.open)
  const musicPlaying = useMusicPanel((state) => state.playing)
  const toggleMusic = useMusicPanel((state) => state.toggle)
  const other = OTHER_LANGUAGE[settings?.language ?? 'en']

  return (
    <div className="header-actions">
      {actions}
      <button
        type="button"
        className="quiet idea-button"
        title={`${t('capture.title')} (Ctrl+Shift+I)`}
        onClick={() => show('capture')}
      >
        <Icon name="plus" size={15} />
        <span>{t('capture.button')}</span>
      </button>
      <button
        type="button"
        className="palette-bar"
        aria-label={t('palette.title')}
        title={`${t('palette.title')} (Ctrl+K)`}
        onClick={() => show('palette')}
      >
        <Icon name="search" size={15} />
        <span>{t('palette.hint')}</span>
        <kbd dir="ltr">Ctrl K</kbd>
      </button>
      <button
        type="button"
        className={musicOpen ? 'quiet music-toggle active' : 'quiet music-toggle'}
        aria-label={t('music.title')}
        title={t('music.title')}
        aria-expanded={musicOpen}
        onClick={toggleMusic}
      >
        <Icon name="music" size={17} />
        {musicPlaying && <span className="music-live" aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="quiet"
        aria-label={t('shortcuts.title')}
        title={`${t('shortcuts.title')} (?)`}
        onClick={() => show('help')}
      >
        <Icon name="help" size={17} />
      </button>
      <button
        type="button"
        className="quiet"
        lang={other.value}
        aria-label={other.name}
        disabled={!settings}
        onClick={() => void switchLanguage().catch(ignore)}
      >
        {other.short}
      </button>
      <button
        type="button"
        className="quiet"
        aria-label={t('frame.theme')}
        disabled={!settings}
        onClick={() => void switchTheme().catch(ignore)}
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
  const body = useRef<HTMLElement>(null)
  useKeptFocus(body)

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
      <main ref={body} className={['frame-body', props.bodyClassName].filter(Boolean).join(' ')}>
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
