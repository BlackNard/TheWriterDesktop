import { BLUEPRINTS } from '@shared/blueprints'
import { ENTITY_TYPES } from '@shared/entityTypes'
import { MODULES } from '@shared/modules'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Icon } from './Icon'

const names = [...MODULES, ...BLUEPRINTS, ...ENTITY_TYPES].map((item) => item.icon)

function drawing(name: string, size?: number): SVGElement {
  const { container } = render(<Icon name={name} size={size} />)
  return container.querySelector('svg')!
}

describe('Icon', () => {
  it.each(names)('has its own drawing for %s', (name) => {
    expect(drawing(name).innerHTML).not.toBe(drawing('no-such-icon').innerHTML)
  })

  it.each(['no-such-icon', 'constructor'])('falls back for the unknown name %s', (name) => {
    expect(drawing(name)).toBeInTheDocument()
  })

  it('is decorative and sized', () => {
    const svg = drawing('search', 32)
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('width', '32')
  })
})
