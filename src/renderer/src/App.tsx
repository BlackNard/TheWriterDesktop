import { useCallback, useEffect, useState } from 'react'
import { I18nextProvider, useTranslation } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { CommandCenter } from './commands/CommandCenter'
import { ErrorBanner } from './components/ErrorBanner'
import { MusicDock } from './components/MusicDock'
import { SprintWatcher } from './components/SprintWatcher'
import { Toasts } from './components/Toasts'
import { UnsavedBanner } from './components/UnsavedBanner'
import { errorKey } from './errors'
import { i18n } from './i18n'
import { LibraryScreen } from './screens/LibraryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { WorkspaceScreen } from './screens/WorkspaceScreen'
import { useSettingsStore } from './state/settingsStore'

interface Startup {
  settled: boolean
  failure: string | null
}

function Shell() {
  const { t } = useTranslation()
  const load = useSettingsStore((state) => state.load)
  const [startup, setStartup] = useState<Startup>({ settled: false, failure: null })

  const loadSettings = useCallback(async () => {
    try {
      await load()
      setStartup({ settled: true, failure: null })
    } catch (error) {
      setStartup({ settled: true, failure: errorKey(error) })
    }
  }, [load])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  if (!startup.settled) {
    return (
      <p className="screen" role="status">
        {t('common.loading')}
      </p>
    )
  }

  return (
    <>
      {startup.failure && (
        <div className="screen">
          <ErrorBanner
            titleKey="app.settingsFailed"
            reasonKey={startup.failure}
            onRetry={() => void loadSettings()}
          />
        </div>
      )}
      <UnsavedBanner />
      <Toasts />
      <SprintWatcher />
      <MusicDock />
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<LibraryScreen />} />
          <Route path="/project/:projectId/:moduleId?/:itemId?" element={<WorkspaceScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
        </Routes>
        <CommandCenter />
      </MemoryRouter>
    </>
  )
}

export function App() {
  return (
    <I18nextProvider i18n={i18n}>
      <Shell />
    </I18nextProvider>
  )
}
