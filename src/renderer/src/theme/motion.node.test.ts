import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (name: string) =>
  readFileSync(join(__dirname, name), 'utf8').split(String.fromCharCode(13)).join('')

describe('one palette for every view', () => {
  for (const name of ['web.css', 'bible.css', 'music.css', 'motion.css']) {
    it(`${name} uses no colour of its own`, () => {
      const hex = read(name).match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
      expect(hex).toEqual([])
    })
  }

  it('maps the scoped tokens onto the app tokens in both themes', () => {
    const web = read('web.css')
    expect(web).toContain('--w-accent: var(--accent)')
    expect(web).toContain('--w-surface: var(--sheet)')
    expect(web).not.toContain("[data-theme='dark'] .web-scope")
  })
})

describe('motion', () => {
  const motion = read('motion.css')
  const tokens = read('tokens.css')

  it('shares durations and easing as tokens', () => {
    for (const name of ['--ease-out', '--dur-fast', '--dur', '--dur-slow']) {
      expect(tokens).toContain(name)
    }
  })

  it('switches animation and transitions off when reduced motion is asked for', () => {
    expect(motion).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration: 0\.01ms/)
    expect(motion).toMatch(/transition-duration: 0\.01ms/)
  })

  it('animates pages, tabs, lists, dialogs and the music panel', () => {
    for (const selector of ['.bw-page', '.bw-tabs::after', '.bw-card-item', '.dialog', '.drawer', '.music-dock']) {
      expect(motion).toContain(selector)
    }
  })
})
