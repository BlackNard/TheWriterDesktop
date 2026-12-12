import type { Migration } from '../migrate'
import { core } from './001-core'
import { items } from './002-items'
import { chapters } from './003-chapters'
import { scenario } from './004-scenario'
import { library } from './005-library'
import { ideas } from './006-ideas'
import { snapshots } from './007-snapshots'
import { tasks } from './008-tasks'
import { plot } from './011-plot'
import { ideaBoard } from './012-idea-board'
import { dayChapters } from './013-day-chapters'
import { music } from './014-music'
import { musicDetails } from './015-music-details'
import { pageSetup } from './016-page-setup'
import { generalNotes } from './017-general-notes'
import { sprints } from './009-sprints'
import { images } from './010-images'

export const MIGRATIONS: Migration[] = [
  core,
  items,
  chapters,
  scenario,
  library,
  ideas,
  snapshots,
  tasks,
  sprints,
  images,
  plot,
  ideaBoard,
  dayChapters,
  music,
  musicDetails,
  pageSetup,
  generalNotes
]
