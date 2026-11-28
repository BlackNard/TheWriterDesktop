import { useTranslation } from 'react-i18next'

export function ErrorBanner(props: { titleKey: string; reasonKey: string; onRetry(): void }) {
  const { t } = useTranslation()
  return (
    <div className="banner error" role="alert">
      <p>
        {t(props.titleKey)} {t(props.reasonKey)}
      </p>
      <button type="button" onClick={props.onRetry}>
        {t('common.retry')}
      </button>
    </div>
  )
}
