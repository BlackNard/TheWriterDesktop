const two = (value: number) => [(value >> 8) & 255, value & 255]
const four = (value: number) => [...two(value >>> 16), ...two(value)]

export function pngOf(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...four(13),
    0x49, 0x48, 0x44, 0x52,
    ...four(width),
    ...four(height)
  ])
}

export function jpegOf(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, ...two(4), 1, 2,
    0xff, 0xc0, ...two(11), 8, ...two(height), ...two(width), 1, 1, 0x11, 0
  ])
}
