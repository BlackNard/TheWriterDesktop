import type { Migration } from '../migrate'
import { core } from './001-core'
import { items } from './002-items'

export const MIGRATIONS: Migration[] = [core, items]
