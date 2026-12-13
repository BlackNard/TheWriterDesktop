import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('getApi', () => {
  it('unwraps the results of the preload bridge by default', async () => {
    vi.stubGlobal('writer', {
      projects: { list: async () => ({ ok: true, value: [] }) },
      workspace: {},
      settings: {},
      backups: {},
      startup: {},
      updates: {},
      manuscript: {},
      snapshots: {},
      tasks: {},
      plot: {},
      vault: {},
      music: {},
      exports: {},
      board: {},
      sprints: {},
      connections: {},
      bible: {},
      images: {},
      notes: {},
      library: {},
      writing: {},
      ideas: {}
    })
    const { getApi } = await import('./api')
    await expect(getApi().projects.list()).resolves.toEqual([])
    expect(getApi()).toBe(getApi())
  })
})
