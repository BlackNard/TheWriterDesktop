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

describe('graph highlight', () => {
  const css = read('bible.css')

  it('never draws a rectangular outline around a node', () => {
    expect(css).toMatch(/\.graph-canvas \.graph-node:focus-visible \{\n {2}outline: none;/)
    expect(read('base.css')).not.toMatch(/\.graph-node[^{]*\{[^}]*outline: [^n]/)
  })

  it('shows keyboard focus with a round halo', () => {
    expect(css).toContain('.graph-canvas .graph-node:focus-visible .graph-halo')
    expect(css).toMatch(/graph-node:focus-visible \.graph-halo \{\n {2}opacity: 1;/)
  })
})

describe('idea board cards', () => {
  const css = read('base.css')
  const board = css.slice(css.indexOf('.board-scroll {'), css.indexOf('.goal-stats {'))

  it('use the app tokens for every colour', () => {
    expect(board.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([])
  })

  it('never scroll inside themselves and clamp very long ideas', () => {
    const card = board.slice(board.indexOf('.board-card {'), board.indexOf('}', board.indexOf('.board-card {')))
    expect(card).not.toContain('overflow: auto')
    expect(card).not.toContain('height: 100%')
    expect(board).toContain('-webkit-line-clamp: 8')
  })

  it('size only the canvas itself, never the icons inside cards', () => {
    expect(board).not.toMatch(/\.board-scroll svg/)
  })

  it('reveal the tools on hover and keyboard focus', () => {
    expect(board).toContain('.board-card:hover .board-tools')
    expect(board).toContain('.board-card:focus-within .board-tools')
  })
})

describe('icon class names', () => {
  it('are never styled as if they were buttons', () => {
    const icons = readFileSync(join(__dirname, '../components/Icon.tsx'), 'utf8')
    const names = [...icons.matchAll(/^ {2}'?([a-z0-9-]+)'?: /gm)].map((match) => match[1])
    expect(names).toContain('link')
    const css = ['base.css', 'bible.css', 'music.css', 'web.css', 'motion.css'].map(read).join('')
    expect(names.filter((name) => new RegExp(`^\\.icon-${name} \\{`, 'm').test(css))).toEqual([])
  })
})
