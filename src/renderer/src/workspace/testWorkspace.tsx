import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { setApi } from '../api'
import { i18n } from '../i18n'
import en from '../i18n/en.json'
import { WorkspaceScreen } from '../screens/WorkspaceScreen'
import type { fakeApi } from '../testApi'

function Location() {
  return <span data-testid="path">{useLocation().pathname}</span>
}

function HistoryBack() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      {HISTORY_BACK}
    </button>
  )
}

export const HISTORY_BACK = 'history back'

export function openWorkspace(api: ReturnType<typeof fakeApi>, path = '/project/p1') {
  setApi(api)
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Link to="/project/p2">switch to p2</Link>
        <Routes>
          <Route path="/" element={<p>library page</p>} />
          <Route path="/project/:projectId/:moduleId?/:itemId?" element={<WorkspaceScreen />} />
        </Routes>
        <Location />
        <HistoryBack />
      </MemoryRouter>
    </I18nextProvider>
  )
  return user
}

export async function openMenu(user: ReturnType<typeof userEvent.setup>, strings = en.frame) {
  await user.click(await screen.findByRole('button', { name: strings.menu }))
  await screen.findByRole('dialog', { name: strings.menuTitle })
}

export const currentPath = () => screen.getByTestId('path').textContent

export const sidebar = () => screen.getByRole('navigation', { name: en.workspace.modules })

export const sidebarLinks = () =>
  within(sidebar())
    .queryAllByRole('link')
    .map((link) => link.textContent)

export const named = (template: string, name: string) => template.replace('{{name}}', name)

export function held<T>() {
  let release!: (value: T) => void
  let fail!: (error: unknown) => void
  const promise = new Promise<T>((resolve, reject) => {
    release = resolve
    fail = reject
  })
  return { promise, release, fail }
}
