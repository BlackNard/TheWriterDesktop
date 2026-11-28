import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

export function WorkspaceScreen() {
  const { t } = useTranslation()
  return (
    <main className="screen">
      <h1>{t('workspace.title')}</h1>
      <Link to="/">{t('nav.backToLibrary')}</Link>
    </main>
  )
}
