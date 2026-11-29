import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

const noRects = (): DOMRectList => Object.assign([], { item: () => null }) as unknown as DOMRectList

for (const prototype of [Range.prototype, Text.prototype] as unknown as {
  getClientRects?: () => DOMRectList
}[]) {
  prototype.getClientRects ??= noRects
}
Range.prototype.getBoundingClientRect ??= () => ({ top: 0, bottom: 0, left: 0, right: 0 }) as DOMRect
