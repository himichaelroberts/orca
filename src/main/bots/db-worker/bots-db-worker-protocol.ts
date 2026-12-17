// Electron-free: shared by the bots DB worker and its client. Requests are namespaced by store, so
// another bot store joins by adding its name and op table.

// `reviews` is the GitHub review inbox's file: not a bot store, but its SQL stays off main the same way.
export const BOTS_DB_STORES = ['items', 'work', 'reviews'] as const

export type BotsDbStoreName = (typeof BOTS_DB_STORES)[number]

export type BotsDbWorkerRequest = {
  id: number
  store: BotsDbStoreName
  /** The store's file: one per profile. */
  path: string
  op: string
  args: unknown[]
}

export type BotsDbWorkerResponse =
  | { id: number; ok: true; value: unknown }
  /** `code` and `data` carry a store's own refusal (an item error) to the caller. */
  | { id: number; ok: false; error: string; code?: string; data?: unknown }
