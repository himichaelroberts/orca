// PR page details on disk, one file per PR, so the page paints at once after a restart.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import {
  PR_PAGE_SNAPSHOT_MAX_AGE_MS,
  PR_PAGE_SNAPSHOT_MAX_ENTRIES,
  PR_PAGE_SNAPSHOT_MAX_ENTRY_BYTES,
  PR_PAGE_SNAPSHOT_MAX_TOTAL_BYTES,
  sanitizePrPageSnapshotDetails,
  type PrPageSnapshot
} from '../../../../shared/github/pull-requests/pr-page-snapshot'
import type { GitHubWorkItemDetails } from '../../../../shared/github/work-items/work-item-types'

export const PR_PAGE_SNAPSHOT_DIRECTORY = 'github-pr-page-cache'
const FILE_VERSION = 1

const FileSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(FILE_VERSION),
    key: z.string(),
    fetchedAt: z.number(),
    details: z.looseObject({
      item: z.looseObject({ number: z.number(), type: z.literal('pr') }),
      body: z.string(),
      comments: z.array(z.unknown())
    })
  })
)

type Limits = {
  maxAgeMs: number
  maxEntries: number
  maxEntryBytes: number
  maxTotalBytes: number
}

export class PrPageSnapshotStore {
  private writes: Promise<unknown> = Promise.resolve()
  private readonly limits: Limits

  constructor(
    private readonly directory: string,
    limits: Partial<Limits> = {},
    private readonly now: () => number = Date.now
  ) {
    this.limits = {
      maxAgeMs: PR_PAGE_SNAPSHOT_MAX_AGE_MS,
      maxEntries: PR_PAGE_SNAPSHOT_MAX_ENTRIES,
      maxEntryBytes: PR_PAGE_SNAPSHOT_MAX_ENTRY_BYTES,
      maxTotalBytes: PR_PAGE_SNAPSHOT_MAX_TOTAL_BYTES,
      ...limits
    }
  }

  /** Hashed so any key is a safe file name on every platform. */
  private fileFor(key: string): string {
    return join(this.directory, `${createHash('sha256').update(key).digest('hex')}.json`)
  }

  async get(key: string): Promise<PrPageSnapshot | null> {
    const file = this.fileFor(key)
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch {
      return null
    }
    let parsed: z.infer<typeof FileSchema>
    try {
      const result = FileSchema.safeParse(JSON.parse(text))
      if (!result.success || result.data.key !== key) {
        return null
      }
      parsed = result.data
    } catch {
      return null
    }
    if (this.now() - parsed.fetchedAt > this.limits.maxAgeMs) {
      await rm(file, { force: true }).catch(() => undefined)
      return null
    }
    // Why: mtime is the LRU clock, so a read keeps the entry from being pruned first.
    const touchedAt = new Date(this.now())
    await utimes(file, touchedAt, touchedAt).catch(() => undefined)
    return {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written by set() from a GitHubWorkItemDetails; the schema checks its required shape.
      details: parsed.details as unknown as GitHubWorkItemDetails,
      fetchedAt: parsed.fetchedAt
    }
  }

  /** Writes are serialized; an entry over the size cap is skipped and any older copy removed. */
  set(key: string, snapshot: PrPageSnapshot): Promise<void> {
    const write = this.writes.then(async () => {
      const file = this.fileFor(key)
      const text = JSON.stringify({
        version: FILE_VERSION,
        key,
        fetchedAt: snapshot.fetchedAt,
        details: sanitizePrPageSnapshotDetails(snapshot.details)
      })
      if (Buffer.byteLength(text) > this.limits.maxEntryBytes) {
        await rm(file, { force: true })
        return
      }
      await mkdir(this.directory, { recursive: true })
      // Temp file then rename, so a reader never sees half an entry; a failed rename only loses a cache entry.
      const tmp = `${file}.${randomUUID()}.tmp`
      try {
        await writeFile(tmp, text, 'utf8')
        await rename(tmp, file)
      } catch (error) {
        await rm(tmp, { force: true }).catch(() => undefined)
        throw error
      }
      const writtenAt = new Date(this.now())
      await utimes(file, writtenAt, writtenAt).catch(() => undefined)
      await this.prune()
    })
    this.writes = write.catch(() => undefined)
    return write
  }

  /** Drops aged-out entries, then the least recently used until within the entry and byte caps. */
  async prune(): Promise<void> {
    let all: string[]
    try {
      all = await readdir(this.directory)
    } catch {
      return
    }
    const now = this.now()
    // A crash between write and rename leaves a temp file; clear it once clearly abandoned.
    for (const name of all.filter((entry) => entry.endsWith('.tmp'))) {
      const file = join(this.directory, name)
      const info = await stat(file).catch(() => null)
      if (info && now - info.mtimeMs > 60 * 60 * 1000) {
        await rm(file, { force: true }).catch(() => undefined)
      }
    }
    const names = all.filter((name) => name.endsWith('.json'))
    const entries: { file: string; usedAt: number; bytes: number }[] = []
    for (const name of names) {
      const file = join(this.directory, name)
      try {
        const info = await stat(file)
        entries.push({ file, usedAt: info.mtimeMs, bytes: info.size })
      } catch {
        // Removed by another prune meanwhile.
      }
    }
    entries.sort((a, b) => b.usedAt - a.usedAt)
    let total = 0
    for (const [index, entry] of entries.entries()) {
      total += entry.bytes
      if (
        now - entry.usedAt > this.limits.maxAgeMs ||
        index >= this.limits.maxEntries ||
        total > this.limits.maxTotalBytes
      ) {
        await rm(entry.file, { force: true }).catch(() => undefined)
      }
    }
  }
}
