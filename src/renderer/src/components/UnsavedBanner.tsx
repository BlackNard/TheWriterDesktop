import { useTranslation } from 'react-i18next'
import { retrySaves, useSaveStatus } from '../state/autosave'

export function UnsavedBanner() {
  const { t } = useTranslation()
  const failed = useSaveStatus((state) => Object.values(state.states).includes('failed'))
  if (!failed) return null
  return (
    <div className="banner error unsaved" role="alert">
      <p>{t('saving.unsaved')}</p>
      <button type="button" onClick={() => void retrySaves()}>
        {t('saving.retryNow')}
      </button>
    </div>
  )
}
