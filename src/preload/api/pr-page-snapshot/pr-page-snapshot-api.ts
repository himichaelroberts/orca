import type { PrPageSnapshot } from '../../../shared/github/pull-requests/pr-page-snapshot'

/** Desktop only: PR page details kept on disk for an instant reopen after restart. */
export type PrPageSnapshotApi = {
  get: (key: string) => Promise<PrPageSnapshot | null>
  set: (key: string, snapshot: PrPageSnapshot) => Promise<void>
}
