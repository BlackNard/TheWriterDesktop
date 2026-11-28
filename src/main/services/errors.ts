export class NotFoundError extends Error {
  readonly code = 'not_found'

  constructor(message: string) {
    super(message)
    this.name = 'NotFoundError'
  }
}
