import { MODULES } from '@shared/modules'
import type { ModuleId } from '@shared/types'
import type { ComponentType } from 'react'
import { BibleModule } from './bible/BibleModule'
import { GoalsModule } from './goals/GoalsModule'
import { IdeasModule } from './ideas/IdeasModule'
import { ManuscriptModule } from './manuscript/ManuscriptModule'
import { ModulePlaceholder } from './ModulePlaceholder'
import { NotebookModule } from './notebook/NotebookModule'
import { ScenarioModule } from './scenario/ScenarioModule'

type ModuleComponent = ComponentType<{ projectId: string; itemId?: string }>

function placeholder(moduleId: ModuleId): ModuleComponent {
  return function Placeholder(props) {
    return <ModulePlaceholder projectId={props.projectId} moduleId={moduleId} />
  }
}

export const MODULE_COMPONENTS: Record<ModuleId, ModuleComponent> = {
  ...(Object.fromEntries(
    MODULES.map((module) => [module.id, placeholder(module.id)])
  ) as Record<ModuleId, ModuleComponent>),
  manuscript: ManuscriptModule,
  bible: BibleModule,
  ideas: IdeasModule,
  plot: ScenarioModule,
  goals: GoalsModule,
  notebook: NotebookModule
}
