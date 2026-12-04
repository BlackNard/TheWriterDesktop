import { nativeImage } from 'electron'
import type { PrepareImage } from './services/pictures'

const COVER_WIDTH = 480
const QUALITY = 85

export const shrinkPicture: PrepareImage = (bytes) => {
  const picture = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (picture.isEmpty()) return null
  const fitted =
    picture.getSize().width > COVER_WIDTH
      ? picture.resize({ width: COVER_WIDTH, quality: 'best' })
      : picture
  return new Uint8Array(fitted.toJPEG(QUALITY))
}
