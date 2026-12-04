import { describe, expect, it, vi } from 'vitest'
import { jpegOf, pngOf } from './testPictures'
import { fitWithin, toPicture } from './pictures'

const same = (bytes: Uint8Array) => bytes

describe('toPicture', () => {
  it.each([
    ['image/png', pngOf(600, 900)],
    ['image/jpeg', jpegOf(600, 900)]
  ])('accepts a %s of an ordinary size', (mime, bytes) => {
    expect(toPicture(bytes, same)).toEqual({ mime, bytes })
  })

  it.each([
    ['a huge PNG', pngOf(30000, 30000)],
    ['a huge JPEG', jpegOf(30000, 30000)],
    ['an enormously tall PNG', pngOf(400, 200000)],
    ['an empty PNG', pngOf(0, 10)],
    ['a PNG without a size', pngOf(10, 10).slice(0, 12)],
    ['a JPEG without a size', jpegOf(10, 10).slice(0, 8)]
  ])('refuses %s before it is decoded', (_name, bytes) => {
    const prepare = vi.fn(same)
    expect(() => toPicture(bytes, prepare)).toThrow('picture')
    expect(prepare).not.toHaveBeenCalled()
  })
})

describe('fitWithin', () => {
  it.each([
    [{ width: 300, height: 400 }, { width: 300, height: 400 }],
    [{ width: 600, height: 900 }, { width: 480, height: 720 }],
    [{ width: 400, height: 4000 }, { width: 96, height: 960 }],
    [{ width: 4000, height: 1 }, { width: 480, height: 1 }]
  ])('fits %o into a cover', (size, fitted) => {
    expect(fitWithin(size, { width: 480, height: 960 })).toEqual(fitted)
  })
})
