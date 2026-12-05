export interface Arrival {
  write?: boolean
  card?: { id: string; fresh: boolean }
}

export const arrivalOf = (state: unknown): Arrival => (state ?? {}) as Arrival
