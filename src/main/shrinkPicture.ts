import { nativeImage } from 'electron'
import { fitWithin, type PrepareImage } from './services/pictures'

const COVER = { width: 480, height: 960 }
const GALLERY = { width: 1280, height: 1280 }
const QUALITY = 85

function shrinkTo(limit: { width: number; height: number }): PrepareImage {
  return (bytes) => {
    const picture = nativeImage.createFromBuffer(Buffer.from(bytes))
    if (picture.isEmpty()) return null
    const size = picture.getSize()
    const target = fitWithin(size, limit)
    const fitted =
      target.width < size.width ? picture.resize({ ...target, quality: 'best' }) : picture
    return new Uint8Array(fitted.toJPEG(QUALITY))
  }
}

export const shrinkPicture: PrepareImage = shrinkTo(COVER)

export const shrinkGalleryPicture: PrepareImage = shrinkTo(GALLERY)
