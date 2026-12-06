import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/db'
import { createTestDatabase, failInsertsInto, NON_STRING_IDS } from '../db/testDatabase'
import { BibleService } from './bibleService'
import { ManuscriptService } from './manuscriptService'
import { ProfileImageService } from './profileImageService'
import { ProjectService } from './projectService'
import { jpegOf, pngOf } from './testPictures'

let db: Db
let dispose: () => void
let images: ProfileImageService
let bible: BibleService
let project: string
let profile: string
let used: Uint8Array[]

beforeEach(async () => {
  const database = await createTestDatabase()
  db = database.db
  dispose = database.dispose
  used = []
  images = new ProfileImageService(db, {
    prepareImage: (bytes) => {
      used.push(bytes)
      return bytes
    }
  })
  bible = new BibleService(db)
  project = new ProjectService(db).create({ title: 'Book', blueprintId: 'novel' }).id
  profile = bible.create(project, { typeKey: 'character', parentId: null, title: 'Mara' }).id
})

afterEach(() => dispose())

const failing = (code: 'validation' | 'not_found') => expect.objectContaining({ code })

describe('adding pictures', () => {
  it('starts empty', () => {
    expect(images.list(profile)).toEqual([])
  })

  it('keeps a picture as a data address in the order it was added', () => {
    images.add(profile, pngOf(10, 10), '  Portrait  ')
    const all = images.add(profile, jpegOf(20, 10))
    expect(all.map((image) => [image.caption, image.position])).toEqual([
      ['Portrait', 0],
      ['', 1]
    ])
    expect(all[0].url).toMatch(/^data:image\/png;base64,/)
    expect(all[1].url).toMatch(/^data:image\/jpeg;base64,/)
    expect(images.list(profile)).toEqual(all)
  })

  it('stores what the image preparation returns', () => {
    const smaller = jpegOf(5, 5)
    const prepared = new ProfileImageService(db, { prepareImage: () => smaller })
    expect(prepared.add(profile, pngOf(50, 50))[0].url).toMatch(/^data:image\/jpeg;base64,/)
    expect(used).toEqual([])
  })

  it('refuses anything that is not a PNG or JPEG picture of a sensible size', () => {
    for (const bad of [
      'text',
      null,
      [1, 2, 3],
      new Uint8Array([1, 2, 3]),
      pngOf(0, 10),
      pngOf(30000, 10),
      pngOf(9000, 9000),
      new Uint8Array(10 * 1024 * 1024 + 1)
    ]) {
      expect(() => images.add(profile, bad)).toThrow(failing('validation'))
    }
    const unreadable = new ProfileImageService(db, { prepareImage: () => null })
    expect(() => unreadable.add(profile, pngOf(10, 10))).toThrow(failing('validation'))
    expect(images.list(profile)).toEqual([])
  })

  it('holds at most twenty pictures', () => {
    for (let count = 0; count < 20; count += 1) images.add(profile, pngOf(10, 10))
    expect(() => images.add(profile, pngOf(10, 10))).toThrow(failing('validation'))
    expect(images.list(profile)).toHaveLength(20)
  })

  it('refuses a caption that is not text, holds a null character or is too long', () => {
    expect(() => images.add(profile, pngOf(10, 10), 4)).toThrow(failing('validation'))
    expect(() => images.add(profile, pngOf(10, 10), 'a\u0000b')).toThrow(failing('validation'))
    expect(() => images.add(profile, pngOf(10, 10), 'x'.repeat(201))).toThrow(failing('validation'))
    expect(images.list(profile)).toEqual([])
  })

  it('refuses unknown profiles and items that are not profiles', () => {
    expect(() => images.add('missing', pngOf(10, 10))).toThrow(failing('not_found'))
    const chapter = new ManuscriptService(db).create(project, {
      typeKey: 'chapter',
      parentId: null,
      title: 'One'
    }).id
    expect(() => images.add(chapter, pngOf(10, 10))).toThrow(failing('not_found'))
    expect(() => images.list(chapter)).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) {
      expect(() => images.list(make(profile) as string)).toThrow(failing('not_found'))
      expect(() => images.add(make(profile) as string, pngOf(10, 10))).toThrow(failing('not_found'))
    }
  })

  it('stores nothing when saving fails', () => {
    failInsertsInto(db, 'item_images')
    expect(() => images.add(profile, pngOf(10, 10))).toThrow()
    expect(images.list(profile)).toEqual([])
  })
})

describe('captions and removal', () => {
  it('changes a caption', () => {
    const [first] = images.add(profile, pngOf(10, 10))
    expect(images.setCaption(first.id, ' A coast ')).toMatchObject({ id: first.id, caption: 'A coast' })
    expect(images.list(profile)[0].caption).toBe('A coast')
    expect(() => images.setCaption(first.id, 3)).toThrow(failing('validation'))
    expect(() => images.setCaption('missing', 'x')).toThrow(failing('not_found'))
    for (const [, make] of NON_STRING_IDS) {
      expect(() => images.setCaption(make(first.id) as string, 'x')).toThrow(failing('not_found'))
    }
  })

  it('removes a picture and closes the gap', () => {
    images.add(profile, pngOf(10, 10), 'a')
    images.add(profile, pngOf(10, 10), 'b')
    const [first, , third] = images.add(profile, pngOf(10, 10), 'c')
    void third
    const after = images.remove(first.id)
    expect(after.map((image) => [image.caption, image.position])).toEqual([
      ['b', 0],
      ['c', 1]
    ])
    expect(() => images.remove(first.id)).toThrow(failing('not_found'))
  })

  it('removes every picture with the profile', () => {
    images.add(profile, pngOf(10, 10))
    bible.delete(profile)
    expect(db.all('SELECT id FROM item_images')).toEqual([])
  })
})
