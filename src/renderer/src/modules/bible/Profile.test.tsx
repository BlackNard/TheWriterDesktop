import { WriterError } from '@shared/ipc'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLanguage } from '../../i18n'
import ar from '../../i18n/ar.json'
import en from '../../i18n/en.json'
import { resetSaves } from '../../state/autosave'
import { useBibleStore } from '../../state/bibleStore'
import { flushPendingEdits } from '../../state/flush'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

const b = en.bible
let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
  api.bible.state.seed({ id: 'c1', projectId: 'p1', title: 'Mara' })
  api.bible.state.seed({ id: 't1', projectId: 'p1', title: 'Tidewalker', typeKey: 'term' })
  api.bible.state.seed({ id: 'l1', projectId: 'p1', title: 'Harbour', typeKey: 'location' })
})

afterEach(() => {
  vi.restoreAllMocks()
  resetSaves()
  useBibleStore.getState().reset()
  useWorkspaceStore.getState().reset()
  applyLanguage('en')
})

async function open(id: string, tab = '') {
  const user = openWorkspace(api, `/project/p1/bible/${id}${tab}`)
  await screen.findByRole('textbox', { name: b.name })
  return user
}

const field = (name: string) => screen.getByRole('textbox', { name })
const picture = () => new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' })

describe('profile fields', () => {
  it('shows the fields of the kind and saves what is typed', async () => {
    const user = await open('c1')
    for (const key of ['aliases', 'role', 'age', 'appearance', 'personality', 'background', 'goal', 'flaw']) {
      expect(field(b.field.character[key as keyof typeof b.field.character])).toBeVisible()
    }
    await user.type(field(b.field.character.role), 'Lighthouse keeper')
    await user.type(field(b.field.character.background), 'Grew up on the coast')
    expect(api.bible.update).not.toHaveBeenCalled()
    await flushPendingEdits()
    expect(api.bible.update).toHaveBeenCalledTimes(1)
    expect(api.bible.update).toHaveBeenCalledWith('c1', {
      fields: { role: 'Lighthouse keeper', background: 'Grew up on the coast' },
      answers: {}
    })
    expect(await screen.findByText(en.editor.saved)).toBeVisible()
  })

  it('shows other fields for places and terms', async () => {
    await open('l1')
    expect(field(b.field.location.atmosphere)).toBeVisible()
    expect(screen.queryByRole('textbox', { name: b.field.character.role })).not.toBeInTheDocument()
  })

  it('keeps typed text when the profile is left and opened again straight away', async () => {
    const user = await open('c1')
    await user.type(field(b.field.character.role), 'Captain')
    await user.click(screen.getByRole('link', { name: b.backToList }))
    await user.click(await screen.findByRole('tab', { name: b.tab.term }))
    await user.click(await screen.findByRole('button', { name: 'Tidewalker' }))
    await user.click(screen.getByRole('link', { name: b.openProfile }))
    await screen.findByRole('textbox', { name: b.field.term.definition })
    await user.click(screen.getByRole('link', { name: b.backToList }))
    await user.click(await screen.findByRole('tab', { name: b.tab.character }))
    await user.click(await screen.findByRole('link', { name: 'Mara' }))
    expect(await screen.findByText('Captain')).toBeVisible()
  })

  it('shows a failed save with a way to retry', async () => {
    api.bible.update.mockRejectedValueOnce(new WriterError('internal', 'x'))
    const user = await open('c1')
    await user.type(field(b.field.character.role), 'Captain')
    await expect(flushPendingEdits()).rejects.toThrow()
    expect(await screen.findByText(en.editor.notSaved)).toBeVisible()
    await user.click(screen.getByRole('button', { name: en.saving.retryNow }))
    await waitFor(() => expect(screen.getByText(en.editor.saved)).toBeVisible())
  })

  it('switches the writing direction of the profile', async () => {
    const user = await open('c1')
    await user.click(screen.getByRole('button', { name: en.editor.rightToLeft }))
    await waitFor(() => expect(api.bible.update).toHaveBeenCalledWith('c1', { direction: 'rtl' }))
    expect(field(b.field.character.role)).toHaveAttribute('dir', 'rtl')
  })

  it('shows a load failure with a way to retry', async () => {
    api.bible.get.mockRejectedValueOnce(new WriterError('internal', 'x'))
    openWorkspace(api, '/project/p1/bible/c1')
    expect(await screen.findByText(new RegExp(b.profileFailed))).toBeVisible()
    screen.getByRole('button', { name: en.common.retry }).click()
    await screen.findByRole('heading', { name: b.overview })
  })
})

describe('the questionnaire', () => {
  it('counts answers and saves them', async () => {
    const user = await open('c1')
    const summary = screen.getByText(b.questionnaire).closest('summary')!
    expect(summary).toHaveTextContent('0 of 11 answered')
    await user.click(summary)
    await user.type(screen.getByRole('textbox', { name: b.question.character.fear }), 'Fire')
    expect(summary).toHaveTextContent('1 of 11 answered')
    await flushPendingEdits()
    expect(api.bible.update).toHaveBeenCalledWith('c1', { fields: {}, answers: { fear: 'Fire' } })
  })

  it('asks places their own questions and terms none', async () => {
    await open('l1')
    expect(screen.getByText(b.question.location.sounds)).toBeInTheDocument()
    expect(screen.queryByText(b.question.character.fear)).not.toBeInTheDocument()
  })

  it('is absent for terms', async () => {
    await open('t1')
    expect(screen.queryByText(b.questionnaire)).not.toBeInTheDocument()
  })
})

describe('pictures', () => {
  it('adds, captions and removes a picture', async () => {
    const user = await open('c1', '?tab=images')
    expect(await screen.findByText(b.noPictures)).toBeVisible()
    await user.upload(screen.getByLabelText(b.addPicture), picture())
    const image = await screen.findByRole('img', { name: 'Picture 1 of Mara' })
    expect(image).toHaveAttribute('src', expect.stringMatching(/^data:image/))
    expect(api.images.add).toHaveBeenCalledWith('c1', expect.any(Uint8Array), '')
    const caption = screen.getByRole('textbox', { name: b.caption })
    await user.type(caption, 'On the pier{Enter}')
    await waitFor(() => expect(api.images.caption).toHaveBeenCalledWith('picture-1', 'On the pier'))
    await user.click(screen.getByRole('button', { name: 'Remove picture 1' }))
    const dialog = await screen.findByRole('dialog', { name: b.removeHeading })
    await user.click(within(dialog).getByRole('button', { name: en.common.cancel }))
    expect(api.images.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Remove picture 1' }))
    await user.click(await screen.findByRole('button', { name: b.removeConfirm }))
    await waitFor(() => expect(screen.getByText(b.noPictures)).toBeVisible())
  })

  it('refuses a file that is too large without sending it', async () => {
    const user = await open('c1', '?tab=images')
    const big = new File([new Uint8Array(1)], 'big.png', { type: 'image/png' })
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 })
    await user.upload(screen.getByLabelText(b.addPicture), big)
    expect(await screen.findByRole('alert')).toHaveTextContent(b.pictureProblem)
    expect(api.images.add).not.toHaveBeenCalled()
  })

  it('shows a refused picture', async () => {
    api.images.add.mockRejectedValueOnce(new WriterError('validation', 'x'))
    const user = await open('c1', '?tab=images')
    await user.upload(screen.getByLabelText(b.addPicture), picture())
    expect(await screen.findByRole('alert')).toHaveTextContent(en.error.validation)
  })

  it('stops at the limit', async () => {
    for (let count = 0; count < 20; count += 1) await api.images.add('c1', new Uint8Array(), '')
    await open('c1', '?tab=images')
    expect(await screen.findByText('A profile holds at most 20 pictures.')).toBeVisible()
    expect(screen.getByLabelText(b.addPicture)).toBeDisabled()
  })
})

describe('profiles in Arabic', () => {
  it('shows Arabic labels, fields and questions right to left', async () => {
    applyLanguage('ar')
    openWorkspace(api, '/project/p1/bible/c1')
    expect(await screen.findByRole('heading', { name: ar.bible.overview })).toBeVisible()
    expect(screen.getByRole('textbox', { name: ar.bible.field.character.role })).toBeVisible()
    expect(screen.getByText(ar.bible.question.character.fear)).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })
})
