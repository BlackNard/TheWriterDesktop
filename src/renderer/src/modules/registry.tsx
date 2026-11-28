import { MODULES } from '@shared/modules'
import type { ModuleId } from '@shared/types'
import type { ComponentType } from 'react'
import { ModulePlaceholder } from './ModulePlaceholder'

type ModuleComponent = ComponentType<{ projectId: string }>

function placeholder(moduleId: ModuleId): ModuleComponent {
  return function Placeholder(props) {
    return <ModulePlaceholder projectId={props.projectId} moduleId={moduleId} />
  }
}

export const MODULE_COMPONENTS = Object.fromEntries(
  MODULES.map((module) => [module.id, placeholder(module.id)])
) as Record<ModuleId, ModuleComponent>
