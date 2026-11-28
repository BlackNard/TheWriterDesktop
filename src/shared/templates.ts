import { getBlueprint } from './blueprints'
import { deepFreeze } from './freeze'
import type { LayoutTemplate, WorkspaceLayout } from './types'
import { createLayout } from './workspace'

function builtIn(id: string, layout: WorkspaceLayout): LayoutTemplate {
  return { id, name: `template.${id}.name`, builtIn: true, layout }
}

export const BUILT_IN_TEMPLATES: LayoutTemplate[] = deepFreeze([
  builtIn('builtin-full-novel', getBlueprint('novel').layout),
  builtIn('builtin-minimal-writing', createLayout(['manuscript', 'notes'])),
  builtIn('builtin-blank', getBlueprint('blank').layout)
])
