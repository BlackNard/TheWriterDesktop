import {
  BookA,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarClock,
  ChartColumn,
  CircleQuestionMark,
  Clapperboard,
  File,
  FileOutput,
  Globe,
  History,
  Images,
  LayoutDashboard,
  ListTodo,
  MapPin,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  UserRound,
  Users,
  type LucideIcon
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  'book-a': BookA,
  'book-marked': BookMarked,
  'book-open': BookOpen,
  calendar: Calendar,
  'calendar-clock': CalendarClock,
  'chart-column': ChartColumn,
  clapperboard: Clapperboard,
  file: File,
  'file-output': FileOutput,
  globe: Globe,
  history: History,
  images: Images,
  'layout-dashboard': LayoutDashboard,
  'list-todo': ListTodo,
  'map-pin': MapPin,
  'notebook-pen': NotebookPen,
  pencil: Pencil,
  plus: Plus,
  search: Search,
  'share-2': Share2,
  'trash-2': Trash2,
  'user-round': UserRound,
  users: Users
}

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const Drawing = Object.hasOwn(ICONS, name) ? ICONS[name] : CircleQuestionMark
  return <Drawing size={size} aria-hidden="true" focusable="false" />
}
