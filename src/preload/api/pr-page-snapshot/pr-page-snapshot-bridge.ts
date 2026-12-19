import { ipcRenderer } from 'electron'
import type { PrPageSnapshotApi } from './pr-page-snapshot-api'

export const prPageSnapshotApi = {
  get: (key) => ipcRenderer.invoke('prPageSnapshot:get', key),
  set: (key, snapshot) => ipcRenderer.invoke('prPageSnapshot:set', key, snapshot)
} satisfies PrPageSnapshotApi
