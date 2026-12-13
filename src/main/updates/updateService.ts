import type { UpdateProblem, UpdateState } from '../../shared/updates'

export interface Updater {
  check(): Promise<string | null>
  download(progress: (percent: number) => void): Promise<void>
  install(): void
}

export class UpdateBlocked extends Error {
  constructor(readonly problem: 'save' | 'backup') {
    super(`The update is blocked by an unfinished ${problem}`)
    this.name = 'UpdateBlocked'
  }
}

export interface UpdateOptions {
  current: string
  updater: Updater | null
  prepare(): Promise<void>
  report(context: string, error: unknown): void
}

export class UpdateService {
  private value: UpdateState

  constructor(private readonly options: UpdateOptions) {
    this.value = {
      current: options.current,
      status: options.updater ? 'idle' : 'unsupported',
      version: null,
      percent: 0,
      problem: null
    }
  }

  state(): UpdateState {
    return { ...this.value }
  }

  async check(): Promise<UpdateState> {
    const { updater } = this.options
    if (!updater || !['idle', 'current', 'available'].includes(this.value.status)) {
      return this.state()
    }
    this.change({ status: 'checking', version: null, percent: 0, problem: null })
    try {
      const version = await updater.check()
      this.change({ status: version ? 'available' : 'current', version })
    } catch (error) {
      this.fail('idle', 'check', error)
    }
    return this.state()
  }

  download(): UpdateState {
    const { updater } = this.options
    if (!updater || this.value.status !== 'available') return this.state()
    this.change({ status: 'downloading', percent: 0, problem: null })
    void this.fetch(updater)
    return this.state()
  }

  async install(): Promise<UpdateState> {
    const { updater, prepare } = this.options
    if (!updater || this.value.status !== 'ready') return this.state()
    this.change({ status: 'installing', problem: null })
    try {
      await prepare()
      updater.install()
    } catch (error) {
      this.fail('ready', error instanceof UpdateBlocked ? error.problem : 'install', error)
    }
    return this.state()
  }

  private async fetch(updater: Updater): Promise<void> {
    try {
      await updater.download((percent) => this.change({ percent: Math.round(percent) }))
      this.change({ status: 'ready', percent: 100 })
    } catch (error) {
      this.fail('available', 'download', error)
    }
  }

  private change(patch: Partial<UpdateState>): void {
    this.value = { ...this.value, ...patch }
  }

  private fail(status: UpdateState['status'], problem: UpdateProblem, error: unknown): void {
    this.options.report(`update ${problem} failed`, error)
    this.change({ status, problem, percent: 0 })
  }
}
