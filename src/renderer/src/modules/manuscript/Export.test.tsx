import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import en from '../../i18n/en.json'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useToasts } from '../../state/toasts'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { fakeApi, fakeProject } from '../../testApi'
import { openWorkspace } from '../../workspace/testWorkspace'

let api: ReturnType<typeof fakeApi>

beforeEach(() => {
  api = fakeApi([fakeProject('p1', 'One')])
  localStorage.clear()
})

afterEach(() => {
  useManuscriptStore.getState().reset()
  useWorkspaceStore.getState().reset()
  useToasts.setState({ toasts: [] })
})

async function openDialog() {
  const user = openWorkspace(api, '/project/p1/manuscript')
  await user.click(await screen.findByRole('button', { name: en.export.open }))
  return user
}

describe('export', () => {
  it('saves one chapter in the chosen format and says so', async () => {
    const { id } = await api.manuscript.create('p1', {
      typeKey: 'chapter',
      parentId: null,
      title: 'Storm'
    })
    const user = await openDialog()
    await user.selectOptions(screen.getByLabelText(en.export.format), 'docx')
    await user.selectOptions(screen.getByLabelText(en.export.what), id)
    await user.click(screen.getByRole('button', { name: en.export.run }))
    await waitFor(() =>
      expect(api.exports.book).toHaveBeenCalledWith('p1', {
        format: 'docx',
        chapterId: id,
        pages: { [id]: [] }
      })
    )
    expect(useToasts.getState().toasts.map((toast) => toast.message)).toEqual([en.export.done])
  })

  it('sends no page breaks for Markdown', async () => {
    const { id } = await api.manuscript.create('p1', {
      typeKey: 'chapter',
      parentId: null,
      title: 'Storm'
    })
    const user = await openDialog()
    await user.selectOptions(screen.getByLabelText(en.export.format), 'markdown')
    await user.selectOptions(screen.getByLabelText(en.export.what), id)
    await user.click(screen.getByRole('button', { name: en.export.run }))
    await waitFor(() =>
      expect(api.exports.book).toHaveBeenCalledWith('p1', { format: 'markdown', chapterId: id })
    )
  })

  it('saves a backup file of the novel', async () => {
    const user = await openDialog()
    await user.selectOptions(screen.getByLabelText(en.export.format), 'backup')
    expect(screen.queryByLabelText(en.export.what)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.export.run }))
    await waitFor(() => expect(api.exports.save).toHaveBeenCalledWith('p1'))
  })
})
