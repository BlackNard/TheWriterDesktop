import { _electron } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { ARABIC, ENGLISH } from './sample-content.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ELECTRON = createRequire(import.meta.url)('electron')
const DAYS_BACK = 120
const DAYS_AHEAD = 7

const text = (value, marks) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) })
const paragraph = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) })
const heading = (value) => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] })
const doc = (content) => ({ type: 'doc', content })

function chapterBody(pool, plan, offset) {
  let next = offset
  const sentences = (count) => {
    const taken = []
    for (let index = 0; index < count; index += 1) {
      taken.push(pool[next % pool.length])
      next += 1 + (next % 3 === 0 ? 1 : 0)
    }
    return taken.join(' ')
  }
  const content = [paragraph(text(plan.opening))]
  for (let index = 0; index < plan.paragraphs; index += 1) {
    if (index === 6) content.push(heading(plan.section))
    if (index === 9) {
      content.push({ type: 'blockquote', content: [paragraph(text(plan.quote, [{ type: 'italic' }]))] })
    }
    if (index === 14) {
      content.push({
        type: 'bulletList',
        content: plan.list.map((entry) => ({ type: 'listItem', content: [paragraph(text(entry))] }))
      })
    }
    if (plan.pageBreakAt === index) content.push({ type: 'pageBreak' })
    content.push(paragraph(text(sentences(3 + (index % 3)))))
  }
  return doc(content)
}

function noteBody(blocks, targets) {
  return doc(
    blocks.map((block) =>
      paragraph(
        ...block.split(/(\[\[[^\]]+\]\])/).filter(Boolean).map((part) => {
          const name = /^\[\[([^\]]+)\]\]$/.exec(part)?.[1]
          if (!name) return text(part)
          const target = targets.get(name)
          if (!target) throw new Error(`No link target called ${name}`)
          return { type: 'wikiLink', attrs: { id: target, label: name } }
        })
      )
    )
  )
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const framed = Buffer.alloc(body.length + 8)
  framed.writeUInt32BE(data.length, 0)
  body.copy(framed, 4)
  framed.writeUInt32BE(crc32(body), body.length + 4)
  return framed
}

function picture(width, height, seed) {
  const colour = (hue, light) => {
    const channel = (shift) => {
      const k = (shift + hue / 30) % 12
      const amount = 0.55 * Math.min(light, 1 - light)
      return Math.round(255 * (light - amount * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
    }
    return [channel(0), channel(8), channel(4)]
  }
  const hue = (seed * 67) % 360
  const rows = Buffer.alloc(height * (1 + width * 3))
  const sunX = width * (0.25 + ((seed * 37) % 50) / 100)
  const sunY = height * 0.32
  const radius = width * 0.16
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const horizon = height * 0.66 + Math.sin(x / (width / 9) + seed) * height * 0.035
      let pixel = colour(hue, 0.78 - (y / height) * 0.3)
      if (Math.hypot(x - sunX, y - sunY) < radius) pixel = colour((hue + 40) % 360, 0.86)
      if (y > horizon) pixel = colour((hue + 170) % 360, 0.38 - ((y - horizon) / height) * 0.4)
      rows.set(pixel, y * (1 + width * 3) + 1 + x * 3)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function tone(notes, seconds) {
  const rate = 22050
  const samples = rate * seconds
  const wave = Buffer.alloc(44 + samples * 2)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(36 + samples * 2, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(rate, 24)
  wave.writeUInt32LE(rate * 2, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(samples * 2, 40)
  for (let index = 0; index < samples; index += 1) {
    const time = index / rate
    const note = notes[Math.floor(time / 2) % notes.length]
    const fade = Math.min(1, (time % 2) * 4, (2 - (time % 2)) * 2)
    const value = Math.sin(2 * Math.PI * note * time) + 0.4 * Math.sin(2 * Math.PI * note * 1.5 * time)
    wave.writeInt16LE(Math.round(value * fade * 5000), 44 + index * 2)
  }
  return wave
}

function localDay(date) {
  const two = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

function daysFromNow(count) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + count)
  return date
}

function connect(page) {
  return async (path, ...args) => {
    const prepared = args.map((arg) =>
      Buffer.isBuffer(arg) ? { base64: arg.toString('base64') } : arg
    )
    const result = await page.evaluate(
      ({ path, args }) => {
        const [area, method] = path.split('.')
        const restored = args.map((arg) =>
          arg && typeof arg === 'object' && typeof arg.base64 === 'string'
            ? Uint8Array.from(atob(arg.base64), (letter) => letter.charCodeAt(0))
            : arg
        )
        return window.writer[area][method](...restored)
      },
      { path, args: prepared }
    )
    if (!result.ok) throw new Error(`${path}: ${result.error.message}`)
    return result.value
  }
}

async function chooseInDialog(app, picked) {
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, picked)
}

async function seedVault(app, api, projectId, story, bible, scratch) {
  const root = join(scratch, `vault-${story.language}`, 'Sample vault')
  for (const [path, body] of Object.entries(story.vault.files)) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, body)
  }
  await chooseInDialog(app, [root])
  await api('vault.scan')
  await api('vault.apply', projectId)
  const notes = await api('notes.general', projectId)
  for (const [title, profiles] of story.vault.filings) {
    const note = notes.find((entry) => entry.title === title && entry.typeKey === 'note')
    if (!note) throw new Error(`No imported note called ${title}`)
    for (const profile of profiles) {
      await api('notes.file', note.id, bible.get(story.bible[profile].name))
    }
  }
}

async function seedNovel(app, api, story, index, scratch) {
  await api('settings.set', { language: story.language })
  const project = await api('projects.create', { title: story.title, blueprintId: 'novel' })
  const id = project.id
  await api('library.update', id, {
    summary: story.summary,
    genre: story.genre,
    period: story.period,
    targetWords: 80000,
    deadline: localDay(daysFromNow(90 + index * 30)),
    pageSize: 'a4'
  })
  await api('library.setCover', id, picture(400, 600, index + 2))

  const direction = story.language === 'ar' ? 'rtl' : 'ltr'
  await api('workspace.enableModule', id, 'goals')
  await api('workspace.enableModule', id, 'plot')
  await api('workspace.enableModule', id, 'bible')
  const items = []
  const create = async (typeKey, title, parentId = null) => {
    const { id: itemId } = await api('manuscript.create', id, { typeKey, parentId, title })
    items.push(itemId)
    return itemId
  }

  const chapters = []
  for (const [number, plan] of story.chapters.entries()) {
    const chapter = await create('chapter', plan.title)
    chapters.push(chapter)
    await api('manuscript.update', chapter, {
      direction,
      synopsis: plan.synopsis,
      status: plan.status
    })
    const body = chapterBody(story.pool, plan, number * 11)
    if (number === 0) {
      await api('manuscript.saveBody', chapter, doc(body.content.slice(0, 5)))
      await api('snapshots.create', chapter, story.snapshots[0])
      await api('manuscript.saveBody', chapter, doc(body.content.slice(0, 12)))
      await api('snapshots.create', chapter, story.snapshots[1])
    }
    await api('manuscript.saveBody', chapter, body)
  }

  const free = await api('manuscript.freePage', id)
  await api('manuscript.update', free.id, { direction })
  await api('manuscript.saveBody', free.id, doc(story.freePage.map((line) => paragraph(text(line)))))

  const scenes = []
  for (const scene of story.scenes) {
    const { title, ...fields } = scene
    const sceneId = await create('scene', title)
    await api('manuscript.update', sceneId, { direction, ...fields })
    scenes.push(sceneId)
  }
  await api('manuscript.groupScenes', id, scenes.slice(0, 3), story.sceneGroup)
  for (const [number, event] of story.events.entries()) {
    const eventId = await create('event', event.title)
    await api('manuscript.update', eventId, {
      direction,
      heading: event.title,
      synopsis: event.synopsis,
      time: event.time,
      place: event.place,
      boardX: 40 + number * 380,
      boardY: 60 + (number % 2) * 180
    })
  }

  for (const [kind, marks] of [
    ['beat', story.beats],
    ['thread', story.threads]
  ]) {
    const board = await api('plot.add', id, kind, marks.map((mark) => mark.title))
    const added = kind === 'beat' ? board.beats : board.threads
    for (const [number, mark] of marks.entries()) {
      await api('plot.update', added[number].id, { note: mark.note, colour: mark.colour })
      for (const scene of mark.scenes) await api('plot.assign', added[number].id, scenes[scene], true)
    }
  }
  await api('plot.arrange', id, [2, 0, 1, 3, 4, 5].map((scene) => scenes[scene]))
  for (const [number, moment] of story.moments.entries()) {
    await api('plot.moment', scenes[number], moment)
  }

  const targets = new Map()
  const entries = new Map()
  for (const entry of story.bible) {
    const parentId = entry.inside ? entries.get(entry.inside) : null
    const created = await api('bible.create', id, {
      typeKey: entry.type,
      parentId,
      title: entry.name
    })
    entries.set(entry.name, created.id)
    targets.set(entry.name, created.id)
    await api('bible.update', created.id, {
      direction,
      fields: entry.fields,
      answers: entry.answers ?? {}
    })
    await api('connections.setTags', created.id, entry.tags)
  }
  for (const [source, target, label] of story.relations) {
    await api('connections.link', entries.get(source), entries.get(target), label)
  }
  let portrait = index * 20
  for (const entry of story.bible) {
    if (entry.type === 'term') continue
    portrait += 1
    await api('images.add', entries.get(entry.name), picture(480, 360, portrait), entry.name)
  }

  const pending = []
  for (const owner of story.notes) {
    const ownerId = entries.get(owner.owner)
    const folder = await api('notes.create', ownerId, {
      typeKey: 'folder',
      folderId: null,
      title: owner.folder
    })
    for (const [number, note] of owner.entries.entries()) {
      const made = await api('notes.create', ownerId, {
        typeKey: 'note',
        folderId: number === 0 ? null : folder.id,
        title: note.title
      })
      targets.set(note.title, made.id)
      pending.push([made.id, note.lines])
    }
  }
  for (const [noteId, lines] of pending) {
    await api('notes.saveBody', noteId, noteBody(lines, targets))
  }

  const ideas = []
  for (const idea of story.ideas) {
    const ideaId = randomUUID()
    await api('ideas.keep', ideaId, id, idea.text)
    await api('board.place', ideaId, {
      x: idea.x,
      y: idea.y,
      colour: idea.colour,
      group: idea.group
    })
    ideas.push(ideaId)
  }
  for (const [first, second] of [
    [0, 1],
    [1, 2],
    [3, 4],
    [0, 5]
  ]) {
    await api('board.link', ideas[first], ideas[second], true)
  }

  for (const [number, task] of story.tasks.entries()) {
    const made = await api('tasks.add', id, task)
    if (number < 2) await api('tasks.update', made.id, { done: true })
  }

  const sprints = []
  for (let number = 0; number < 4; number += 1) {
    const sprint = await api('sprints.start', id, { minutes: 15 + number * 5, targetWords: 400 })
    await api('sprints.finish', sprint.id)
    sprints.push(sprint.id)
  }

  await seedVault(app, api, id, story, entries, scratch)
  await api('workspace.saveTemplate', id, story.template)
  return { id, chapters, sprints }
}

async function seedMusic(app, api, scratch) {
  const tracks = [
    { title: 'Harbour at dawn', artist: 'Sample tones', notes: [220, 277.18, 329.63, 277.18] },
    { title: 'Lamp room', artist: 'Sample tones', notes: [196, 246.94, 293.66, 246.94] },
    { title: 'مطر على الميناء', artist: 'نغمات تجريبية', notes: [174.61, 220, 261.63, 220] },
    { title: 'Night watch', artist: 'Sample tones', notes: [146.83, 174.61, 220, 174.61] }
  ]
  const files = tracks.map((track, index) => {
    const file = join(scratch, `tone-${index + 1}.wav`)
    writeFileSync(file, tone(track.notes, 40))
    return file
  })
  await chooseInDialog(app, files)
  const added = (await api('music.addFiles')).tracks
  for (const [index, track] of tracks.entries()) {
    await api('music.editTrack', added[index].id, track.title, track.artist)
    await api('music.setDuration', added[index].id, 40)
  }
  for (const [name, members] of [
    ['Writing', [0, 1, 3]],
    ['مزاج المساء', [2, 0]]
  ]) {
    const made = (await api('music.createPlaylist', name)).playlists.at(-1)
    for (const member of members) await api('music.setInPlaylist', made.id, added[member].id, true)
  }
}

function backdate(folder, novels) {
  const db = new DatabaseSync(join(folder, 'library.db'))
  db.exec('BEGIN')
  db.exec('DELETE FROM writing_days')
  db.exec('DELETE FROM writing_day_chapters')
  const day = db.prepare('INSERT INTO writing_days (project_id, day, words) VALUES (?, ?, ?)')
  const touched = db.prepare('INSERT INTO writing_day_chapters (day, chapter_id) VALUES (?, ?)')
  const sprint = db.prepare(
    'UPDATE sprints SET started_at = ?, seen_at = ?, ended_at = ?, words = ? WHERE id = ?'
  )
  for (let offset = -DAYS_BACK; offset <= DAYS_AHEAD; offset += 1) {
    if (offset < -40 && offset % 5 === 0) continue
    const date = localDay(daysFromNow(offset))
    const novel = novels[Math.abs(offset) % 3 === 0 ? 1 : 0]
    day.run(novel.id, date, 220 + ((Math.abs(offset) * 137) % 900))
    touched.run(date, novel.chapters[Math.abs(offset) % novel.chapters.length])
  }
  for (const novel of novels) {
    for (const [index, id] of novel.sprints.entries()) {
      const started = daysFromNow(-1 - index * 3)
      const ended = new Date(started.getTime() + (15 + index * 5) * 60_000)
      sprint.run(
        started.toISOString(),
        ended.toISOString(),
        ended.toISOString(),
        310 + index * 95,
        id
      )
    }
  }
  db.exec('COMMIT')
  db.close()
}

export async function seedSample(folder) {
  const target = resolve(folder)
  if (existsSync(target) && readdirSync(target).length > 0) {
    throw new Error(`Sample data needs an empty folder: ${target}`)
  }
  mkdirSync(target, { recursive: true })
  const scratch = mkdtempSync(join(tmpdir(), 'thewriter-sample-'))
  const env = { ...process.env, THEWRITER_HEADLESS: '1', THEWRITER_USER_DATA: target }
  delete env.ELECTRON_RENDERER_URL
  delete env.ELECTRON_RUN_AS_NODE
  let novels
  try {
    const app = await _electron.launch({ executablePath: ELECTRON, args: [ROOT], env })
    try {
      const used = await app.evaluate(({ app }) => app.getPath('userData'))
      if (resolve(used) !== target) throw new Error(`The app opened ${used} instead of ${target}`)
      const page = await app.firstWindow()
      await page.waitForLoadState('load')
      const api = connect(page)
      await api('library.setWriter', { name: 'Sample Author', dailyGoal: 500 })
      novels = [
        await seedNovel(app, api, ARABIC, 1, scratch),
        await seedNovel(app, api, ENGLISH, 0, scratch)
      ]
      novels.reverse()
      await seedMusic(app, api, scratch)
      await api('settings.set', { language: 'en' })
    } finally {
      await app.close()
    }
    backdate(target, novels)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Give the folder to fill')
  await seedSample(process.argv[2])
  console.log(`Sample data written to ${resolve(process.argv[2])}`)
}
