import type { Migration } from '../migrate'
import { core } from './001-core'

export const MIGRATIONS: Migration[] = [core]
