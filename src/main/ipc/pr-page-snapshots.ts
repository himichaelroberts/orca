import { join } from 'node:path'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import {
  PR_PAGE_SNAPSHOT_DIRECTORY,
  PrPageSnapshotStore
} from '../github/pull-requests/page-cache/pr-page-snapshot-store'
import {
  isPrPageSnapshotKey,
  type PrPageSnapshot
} from '../../shared/github/pull-requests/pr-page-snapshot'

let store: PrPageSnapshotStore | null = null
function snapshotStore(): PrPageSnapshotStore {
  store ??= new PrPageSnapshotStore(join(getProfileUserDataPath(), PR_PAGE_SNAPSHOT_DIRECTORY))
  return store
}

function isSnapshot(value: unknown): value is PrPageSnapshot {
  return (
    !!value &&
    typeof value === 'object' &&
    'fetchedAt' in value &&
    typeof value.fetchedAt === 'number' &&
    'details' in value &&
    !!value.details &&
    typeof value.details === 'object'
  )
}

export function registerPrPageSnapshotHandlers(ipc: IpcHandleRegistrar): void {
  ipc.handle('prPageSnapshot:get', (_event, key: unknown) =>
    isPrPageSnapshotKey(key) ? snapshotStore().get(key) : null
  )
  ipc.handle('prPageSnapshot:set', async (_event, key: unknown, snapshot: unknown) => {
    if (isPrPageSnapshotKey(key) && isSnapshot(snapshot)) {
      await snapshotStore()
        .set(key, snapshot)
        .catch((error: unknown) => console.warn('[pr-page-snapshot] write failed', error))
    }
  })
}
