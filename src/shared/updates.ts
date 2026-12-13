export type UpdateStatus =
  | 'unsupported'
  | 'idle'
  | 'checking'
  | 'current'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'

export type UpdateProblem = 'check' | 'download' | 'save' | 'backup' | 'install'

export interface UpdateState {
  current: string
  status: UpdateStatus
  version: string | null
  percent: number
  problem: UpdateProblem | null
}
