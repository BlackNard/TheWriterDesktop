import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useStartupStore } from '../state/startupStore'

export function StartupWarnings() {
  const { t } = useTranslation()
  const count = useStartupStore((state) => state.count)
  const load = useStartupStore((state) => state.load)
  const dismiss = useStartupStore((state) => state.dismiss)

  useEffect(() => {
    load().catch(() => undefined)
  }, [load])

  if (!count) return null

  return (
    <div className="banner warning" role="status">
      <div>
        <p>{t('startup.warning')}</p>
        {count > 1 && <p className="muted">{t('startup.count', { count })}</p>}
      </div>
      <button type="button" onClick={dismiss}>
        {t('startup.dismiss')}
      </button>
    </div>
  )
}
