import { randomUUID } from 'node:crypto'
import { COLOURS } from '@shared/manuscript'
import { PLOT_LIMITS, type MarkKind, type PlotBoard, type PlotMark } from '@shared/plot'
import type { SceneColour } from '@shared/types'
import { isRecord, rejectNull, ValidationError } from '@shared/validation'
import type { Db } from '../db/db'
import { ProjectsRepo } from '../repos/projectsRepo'
import { NotFoundError } from './errors'
import { requireId } from './ids'

interface MarkRow {
  id: string
  projectId: string
  kind: MarkKind
  title: string
  note: string
  colour: SceneColour
}

interface ItemRow {
  projectId: string
  typeKey: string
}

const SELECT_MARK = 'SELECT id, project_id AS projectId, kind, title, note, colour FROM plot_marks'
const ALLOWED: Record<MarkKind, string[]> = { beat: ['chapter', 'scene'], thread: ['scene'] }

function textOf(raw: unknown, name: string, limit: number, required = false): string {
  if (typeof raw !== 'string') throw new ValidationError(`${name} must be text`)
  const text = rejectNull(raw).trim()
  if ([...text].length > limit || (required && !text)) {
    throw new ValidationError(`${name} must be ${required ? 1 : 0} to ${limit} characters`)
  }
  return text
}

export class PlotService {
  private readonly projects: ProjectsRepo
  private readonly newId: () => string

  constructor(
    private readonly db: Db,
    deps: { newId?: () => string } = {}
  ) {
    this.projects = new ProjectsRepo(db)
    this.newId = deps.newId ?? (() => randomUUID())
  }

  get(projectId: string): PlotBoard {
    return this.board(this.requireProject(projectId))
  }

  add(projectId: string, kind: unknown, titles: unknown): PlotBoard {
    const project = this.requireProject(projectId)
    if (kind !== 'beat' && kind !== 'thread') throw new ValidationError('Unknown kind of mark')
    if (!Array.isArray(titles) || titles.length === 0 || titles.length > PLOT_LIMITS.marks) {
      throw new ValidationError('Give the names to add')
    }
    const names = titles.map((title) => textOf(title, 'A name', PLOT_LIMITS.title, true))
    this.db.transaction(() => {
      const existing = this.marksOfKind(project, kind)
      if (existing.length + names.length > PLOT_LIMITS.marks) {
        throw new ValidationError(`No more than ${PLOT_LIMITS.marks}`)
      }
      let position = existing.length
      for (const name of names) {
        this.db.run(
          'INSERT INTO plot_marks (id, project_id, kind, position, title) VALUES (?, ?, ?, ?, ?)',
          this.newId(),
          project,
          kind,
          position,
          name
        )
        position += 1
      }
    })
    return this.board(project)
  }

  update(id: string, patch: unknown): PlotBoard {
    const mark = this.requireMark(id)
    const known = ['title', 'note', 'colour']
    if (!isRecord(patch) || Object.keys(patch).some((key) => !known.includes(key))) {
      throw new ValidationError('Only the name, note and colour can change')
    }
    const { title, note, colour } = patch
    if (colour !== undefined && !COLOURS.includes(colour as SceneColour)) {
      throw new ValidationError('Unknown colour')
    }
    this.db.run(
      'UPDATE plot_marks SET title = ?, note = ?, colour = ? WHERE id = ?',
      title === undefined ? mark.title : textOf(title, 'A name', PLOT_LIMITS.title, true),
      note === undefined ? mark.note : textOf(note, 'A note', PLOT_LIMITS.note),
      (colour as SceneColour | undefined) ?? mark.colour,
      mark.id
    )
    return this.board(mark.projectId)
  }

  move(id: string, step: unknown): PlotBoard {
    const mark = this.requireMark(id)
    if (step !== 1 && step !== -1) throw new ValidationError('A mark moves one place')
    this.db.transaction(() => {
      const ids = this.marksOfKind(mark.projectId, mark.kind).map((row) => row.id)
      const from = ids.indexOf(mark.id)
      const to = from + step
      if (to < 0 || to >= ids.length) return
      ids.splice(from, 1)
      ids.splice(to, 0, mark.id)
      this.number(ids)
    })
    return this.board(mark.projectId)
  }

  remove(id: string): PlotBoard {
    const mark = this.requireMark(id)
    this.db.transaction(() => {
      this.db.run('DELETE FROM plot_marks WHERE id = ?', mark.id)
      this.number(this.marksOfKind(mark.projectId, mark.kind).map((row) => row.id))
    })
    return this.board(mark.projectId)
  }

  assign(id: string, itemId: unknown, on: unknown): PlotBoard {
    const mark = this.requireMark(id)
    if (typeof on !== 'boolean') throw new ValidationError('Assigned or not')
    const item = this.requireItem(itemId, mark.projectId, ALLOWED[mark.kind])
    this.db.run(
      on
        ? 'INSERT INTO plot_mark_items (mark_id, item_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM plot_mark_items WHERE mark_id = ? AND item_id = ?',
      mark.id,
      item
    )
    return this.board(mark.projectId)
  }

  arrange(projectId: string, itemIds: unknown): PlotBoard {
    const project = this.requireProject(projectId)
    if (!Array.isArray(itemIds)) throw new ValidationError('Give the scenes in story order')
    this.db.transaction(() => {
      const ids = [...new Set(itemIds)].map((id) => this.requireItem(id, project, ['scene']))
      const moments = new Map(this.story(project).map((place) => [place.itemId, place.moment]))
      this.db.run(
        'DELETE FROM story_places WHERE item_id IN (SELECT id FROM items WHERE project_id = ?)',
        project
      )
      ids.forEach((id, position) => {
        this.db.run(
          'INSERT INTO story_places (item_id, position, moment) VALUES (?, ?, ?)',
          id,
          position,
          moments.get(id) ?? ''
        )
      })
    })
    return this.board(project)
  }

  moment(itemId: string, text: unknown): PlotBoard {
    const moment = textOf(text, 'A story time', PLOT_LIMITS.moment)
    const placed = this.db.get<{ projectId: string }>(
      `SELECT items.project_id AS projectId FROM story_places
       JOIN items ON items.id = story_places.item_id WHERE item_id = ?`,
      requireId(itemId)
    )
    if (!placed) throw new NotFoundError(`Not on the timeline: ${itemId}`)
    this.db.run('UPDATE story_places SET moment = ? WHERE item_id = ?', moment, itemId)
    return this.board(placed.projectId)
  }

  private board(projectId: string): PlotBoard {
    const links = this.db.all<{ markId: string; itemId: string }>(
      `SELECT mark_id AS markId, item_id AS itemId FROM plot_mark_items
       JOIN plot_marks ON plot_marks.id = mark_id WHERE project_id = ?`,
      projectId
    )
    const marks = (kind: MarkKind): PlotMark[] =>
      this.marksOfKind(projectId, kind).map(({ id, title, note, colour }) => ({
        id,
        title,
        note,
        colour,
        itemIds: links.filter((link) => link.markId === id).map((link) => link.itemId)
      }))
    return { beats: marks('beat'), threads: marks('thread'), story: this.story(projectId) }
  }

  private story(projectId: string) {
    return this.db.all<{ itemId: string; moment: string }>(
      `SELECT item_id AS itemId, moment FROM story_places
       JOIN items ON items.id = item_id WHERE project_id = ? ORDER BY story_places.position`,
      projectId
    )
  }

  private marksOfKind(projectId: string, kind: MarkKind): MarkRow[] {
    return this.db.all<MarkRow>(
      `${SELECT_MARK} WHERE project_id = ? AND kind = ? ORDER BY position`,
      projectId,
      kind
    )
  }

  private number(ids: string[]): void {
    ids.forEach((id, position) => {
      this.db.run('UPDATE plot_marks SET position = ? WHERE id = ?', position, id)
    })
  }

  private requireProject(id: string): string {
    const project = this.projects.find(requireId(id))
    if (!project) throw new NotFoundError(`Unknown project: ${id}`)
    return project.id
  }

  private requireMark(id: string): MarkRow {
    const mark = this.db.get<MarkRow>(`${SELECT_MARK} WHERE id = ?`, requireId(id))
    if (!mark) throw new NotFoundError(`Unknown beat or thread: ${id}`)
    return mark
  }

  private requireItem(raw: unknown, projectId: string, types: string[]): string {
    if (typeof raw !== 'string') throw new ValidationError('Item id must be text')
    const item = this.db.get<ItemRow>(
      `SELECT project_id AS projectId, type_key AS typeKey FROM items
       WHERE id = ? AND kind = 'manuscript'`,
      requireId(raw)
    )
    if (!item || item.projectId !== projectId) throw new NotFoundError(`Unknown item: ${raw}`)
    if (!types.includes(item.typeKey)) throw new ValidationError(`A ${item.typeKey} cannot be used here`)
    return raw
  }
}
