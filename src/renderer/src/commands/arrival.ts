export interface Arrival {
  write?: boolean
  card?: { id: string; fresh: boolean }
  find?: { query: string; occurrence: number }
}

export const arrivalOf = (state: unknown): Arrival => (state ?? {}) as Arrival
