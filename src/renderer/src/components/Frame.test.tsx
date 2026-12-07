import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setApi } from '../api'
import { applyLanguage, i18n } from '../i18n'
import ar from '../i18n/ar.json'
import en from '../i18n/en.json'
import { useSettingsStore } from '../state/settingsStore'
import { useToasts } from '../state/toasts'
import { fakeApi } from '../testApi'
import { applyTheme } from '../theme/theme'
import { ConfirmDialog } from './ConfirmDialog'
import { Frame } from './Frame'
import { Toasts } from './Toasts'

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi()
  setApi(api)
  useSettingsStore.setState({ settings: { language: 'en', theme: 'light' } })
  applyLanguage('en')
  applyTheme('light')
})

afterEach(() => {
  useToasts.getState().clear()
  applyLanguage('en')
  applyTheme('light')
})

function show(element: React.ReactNode) {
  const user = userEvent.setup()
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        {element}
        <Toasts />
      </MemoryRouter>
    </I18nextProvider>
  )
  return user
}

const crumbs = [
  { label: 'Library', to: '/' },
  { label: 'The Salt Harbour', to: '/novel' },
  { label: 'Manuscript' }
]

describe('Frame header', () => {
  it('names the app when there is nothing to trace back', () => {
    show(<Frame crumbs={[]} menu={() => <p>entries</p>}>content</Frame>)
    expect(screen.getByText('TheWriter')).toBeVisible()
    expect(screen.queryByRole('navigation', { name: en.frame.breadcrumb })).not.toBeInTheDocument()
  })

  it('shows where you are, linking every step but the last', () => {
    show(<Frame crumbs={crumbs} menu={() => null}>content</Frame>)
    const trail = screen.getByRole('navigation', { name: en.frame.breadcrumb })
    expect(within(trail).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/novel'])
    expect(within(trail).getByText('Manuscript').closest('[aria-current]')).toHaveAttribute('aria-current', 'page')
  })

  it('puts the page in a main area', () => {
    show(<Frame crumbs={[]} menu={() => null}><p>hello</p></Frame>)
    expect(within(screen.getByRole('main')).getByText('hello')).toBeVisible()
  })

  it('can hide the header while keeping the page', () => {
    show(<Frame crumbs={crumbs} menu={() => null} hideChrome><p>hello</p></Frame>)
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.frame.menu })).not.toBeInTheDocument()
    expect(screen.getByText('hello')).toBeVisible()
  })

  it('offers extra actions beside the language and theme buttons', () => {
    show(<Frame crumbs={[]} menu={() => null} actions={<button type="button">Extra</button>}>x</Frame>)
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Extra' })).toBeVisible()
  })
})

describe('Frame menu', () => {
  it('opens a modal menu with its entries and closes it from its own button', async () => {
    const user = show(<Frame crumbs={[]} menu={() => <p>entries</p>}>x</Frame>)
    const opener = screen.getByRole('button', { name: en.frame.menu })
    await user.click(opener)
    const menu = screen.getByRole('dialog', { name: en.frame.menuTitle })
    expect(menu).toHaveAttribute('aria-modal', 'true')
    expect(menu).toHaveClass('drawer')
    expect(within(menu).getByText('entries')).toBeVisible()
    await user.click(within(menu).getByRole('button', { name: en.frame.closeMenu }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('closes with Escape and hands the focus back', async () => {
    const user = show(<Frame crumbs={[]} menu={() => <p>entries</p>}>x</Frame>)
    await user.click(screen.getByRole('button', { name: en.frame.menu }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.frame.menu })).toHaveFocus()
  })

  it('lets an entry close the menu', async () => {
    const user = show(
      <Frame crumbs={[]} menu={(close) => <button type="button" onClick={close}>Go</button>}>x</Frame>
    )
    await user.click(screen.getByRole('button', { name: en.frame.menu }))
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the keyboard inside the menu', async () => {
    const user = show(<Frame crumbs={[]} menu={() => <a href="#a">One</a>}>x</Frame>)
    await user.click(screen.getByRole('button', { name: en.frame.menu }))
    const menu = screen.getByRole('dialog')
    await user.tab()
    expect(menu).toContainElement(document.activeElement as HTMLElement)
    await user.tab()
    await user.tab()
    expect(menu).toContainElement(document.activeElement as HTMLElement)
  })

  it('sends Escape to a dialog opened inside the menu first', async () => {
    const user = show(
      <Frame
        crumbs={[]}
        menu={() => (
          <ConfirmDialog title="Sure?" confirmLabel="Yes" onConfirm={async () => {}} onCancel={() => {}}>
            <p>body</p>
          </ConfirmDialog>
        )}
      >
        x
      </Frame>
    )
    await user.click(screen.getByRole('button', { name: en.frame.menu }))
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    await user.keyboard('{Escape}')
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    expect(screen.getByRole('dialog', { name: en.frame.menuTitle })).toBeVisible()
  })
})

describe('language and theme', () => {
  it('switches to Arabic and back from the header', async () => {
    const user = show(<Frame crumbs={[]} menu={() => null}>x</Frame>)
    await user.click(screen.getByRole('button', { name: 'العربية' }))
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'))
    expect(api.settings.set).toHaveBeenCalledWith({ language: 'ar' })
    expect(screen.getByRole('button', { name: ar.frame.menu })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'English' }))
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'ltr'))
    expect(api.settings.set).toHaveBeenLastCalledWith({ language: 'en' })
  })

  it('switches between light and dark', async () => {
    const user = show(<Frame crumbs={[]} menu={() => null}>x</Frame>)
    await user.click(screen.getByRole('button', { name: en.frame.theme }))
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'))
    expect(api.settings.set).toHaveBeenCalledWith({ theme: 'dark' })
    await user.click(screen.getByRole('button', { name: en.frame.theme }))
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'))
  })

  it('treats the system theme by what is showing', async () => {
    useSettingsStore.setState({ settings: { language: 'en', theme: 'system' } })
    applyTheme('dark')
    const user = show(<Frame crumbs={[]} menu={() => null}>x</Frame>)
    document.documentElement.setAttribute('data-theme', 'dark')
    await user.click(screen.getByRole('button', { name: en.frame.theme }))
    expect(api.settings.set).toHaveBeenCalledWith({ theme: 'light' })
  })
})

describe('toasts', () => {
  it('announce a short message and can be dismissed', async () => {
    const user = show(<Frame crumbs={[]} menu={() => null}>x</Frame>)
    useToasts.getState().show('Saved.')
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
    await user.click(screen.getByRole('button', { name: en.frame.toastClose }))
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  })
})

describe('focus and descriptions', () => {
  function Rows() {
    const [rows, setRows] = useState(['one', 'two'])
    return (
      <ul>
        {rows.map((row) => (
          <li key={row}>
            <button type="button" onClick={() => setRows(rows.filter((other) => other !== row))}>
              {row}
            </button>
          </li>
        ))}
      </ul>
    )
  }

  it('keeps focus in the page when the focused item is removed', async () => {
    const user = show(
      <Frame crumbs={[]} menu={() => null}>
        <Rows />
      </Frame>
    )
    await user.tab()
    screen.getByRole('button', { name: 'one' }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('button', { name: 'two' })).toHaveFocus())
  })

  it('describes a confirmation', () => {
    show(
      <ConfirmDialog title="Delete" confirmLabel="Yes" onConfirm={async () => {}} onCancel={() => {}}>
        <p>This cannot be undone.</p>
      </ConfirmDialog>
    )
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('This cannot be undone.')
  })
})
