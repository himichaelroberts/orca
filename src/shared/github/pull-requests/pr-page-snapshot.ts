import type { GitHubWorkItemDetails } from '../work-items/work-item-types'

/** A PR page's details as last read from GitHub, kept on disk so a reopen after restart paints at once. */
export type PrPageSnapshot = {
  details: GitHubWorkItemDetails
  fetchedAt: number
}

export type PrPageSnapshotIdentity = {
  /** GitHub host, e.g. github.com. */
  githubHost: string
  /** Where gh runs: `local` or `env:<environmentId>`. */
  execution: string
  /** The bound gh login, or `ambient` for whatever gh is signed in as. */
  account: string
  owner: string
  repo: string
  number: number
}

export const PR_PAGE_SNAPSHOT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
export const PR_PAGE_SNAPSHOT_MAX_ENTRIES = 200
export const PR_PAGE_SNAPSHOT_MAX_ENTRY_BYTES = 1024 * 1024
export const PR_PAGE_SNAPSHOT_MAX_TOTAL_BYTES = 32 * 1024 * 1024

export function prPageSnapshotKey(identity: PrPageSnapshotIdentity): string {
  return [
    identity.githubHost.trim().toLowerCase(),
    identity.execution,
    identity.account,
    identity.owner.toLowerCase(),
    identity.repo.toLowerCase(),
    String(identity.number)
  ]
    .map(encodeURIComponent)
    .join('/')
}

// Why: GitHub's private image URLs carry short-lived signed tokens; the cache holds no credentials.
const CREDENTIAL_BEARING_KEYS = new Set(['bodyImageUrls'])

function withoutCredentialBearingFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutCredentialBearingFields)
  }
  if (value === null || typeof value !== 'object') {
    return value
  }
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(value)) {
    if (!CREDENTIAL_BEARING_KEYS.has(key)) {
      out[key] = withoutCredentialBearingFields(field)
    }
  }
  return out
}

/** The details as stored: signed URLs dropped. The page re-reads them on its background refresh. */
export function sanitizePrPageSnapshotDetails(
  details: GitHubWorkItemDetails
): GitHubWorkItemDetails {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only optional bodyImageUrls fields are removed, so the copy is still a GitHubWorkItemDetails.
  return withoutCredentialBearingFields(details) as GitHubWorkItemDetails
}

export function isPrPageSnapshotKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024
}
