import type { Migration } from '../migrate'
import { core } from './001-core'
import { items } from './002-items'
import { chapters } from './003-chapters'
import { scenario } from './004-scenario'
import { library } from './005-library'

export const MIGRATIONS: Migration[] = [core, items, chapters, scenario, library]
