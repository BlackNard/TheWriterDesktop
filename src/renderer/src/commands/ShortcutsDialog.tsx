import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/Dialog'
import { SHORTCUT_SECTIONS } from './shortcuts'

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const { t } = useTranslation()
  return (
    <Dialog title={t('shortcuts.title')} onClose={onClose}>
      {SHORTCUT_SECTIONS.map((section) => (
        <section key={section.id} className="shortcut-section">
          <h3>{t(`shortcuts.sections.${section.id}`)}</h3>
          <dl>
            {section.rows.map((row) => (
              <Fragment key={row.label}>
                <dt>
                  {row.keys.map((keys) => (
                    <kbd key={keys} dir="ltr">
                      {keys}
                    </kbd>
                  ))}
                </dt>
                <dd>{t(`shortcuts.rows.${row.label}`)}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
      <div className="actions">
        <button type="button" className="primary" data-autofocus onClick={onClose}>
          {t('shortcuts.close')}
        </button>
      </div>
    </Dialog>
  )
}
