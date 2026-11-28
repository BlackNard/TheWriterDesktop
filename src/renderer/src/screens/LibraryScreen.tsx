import { useTranslation } from 'react-i18next'

export function LibraryScreen() {
  const { t } = useTranslation()
  return (
    <main className="screen">
      <h1>{t('library.title')}</h1>
    </main>
  )
}
