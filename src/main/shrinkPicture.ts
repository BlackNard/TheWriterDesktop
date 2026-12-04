import { nativeImage } from 'electron'
import { fitWithin, type PrepareImage } from './services/pictures'

const COVER = { width: 480, height: 960 }
const QUALITY = 85

export const shrinkPicture: PrepareImage = (bytes) => {
  const picture = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (picture.isEmpty()) return null
  const size = picture.getSize()
  const target = fitWithin(size, COVER)
  const fitted =
    target.width < size.width ? picture.resize({ ...target, quality: 'best' }) : picture
  return new Uint8Array(fitted.toJPEG(QUALITY))
}
