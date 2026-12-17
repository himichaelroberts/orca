// Each linked project's always-on instruction file, read in link order on this host.
import { lstat, open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Bot } from '../../shared/bot-types'
import type { Repo } from '../../shared/repository/repo-types'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../shared/execution-host/execution-host'
import {
  BOT_SHARED_INSTRUCTIONS_FILE,
  uniqueBundleNames,
  type BotSharedBundle,
  type BotSharedBundleStatus
} from '../../shared/bots/bot-shared-instructions'

const MAX_INSTRUCTIONS_BYTES = 64 * 1024

export type BotSharedBundleRead = {
  /** Loaded bundles, in link order. */
  bundles: BotSharedBundle[]
  /** Every linked project, in link order, with what became of it. */
  statuses: BotSharedBundleStatus[]
  /** A read failed for a reason other than the file being absent: the bundles are incomplete. */
  failed: boolean
}

type FileRead = { text: string } | 'absent' | 'refused' | 'failed'

/** A real file under the cap. A link could name any file on the computer, so it never counts. */
async function readInstructions(path: string): Promise<FileRead> {
  let entry
  try {
    entry = await lstat(path)
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'ENOENT'
      ? 'absent'
      : 'failed'
  }
  if (!entry.isFile() || entry.size > MAX_INSTRUCTIONS_BYTES) {
    return 'refused'
  }
  try {
    const file = await open(path, 'r')
    try {
      const buffer = Buffer.alloc(entry.size)
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
      return { text: buffer.toString('utf8', 0, bytesRead) }
    } finally {
      await file.close()
    }
  } catch {
    return 'failed'
  }
}

/** The bot's own links only (`skillProjects`), not a bound Project's repos: a bundle is opted into. */
export async function readBotSharedBundles(
  bot: Pick<Bot, 'skillProjects'>,
  repos: readonly Repo[]
): Promise<BotSharedBundleRead> {
  const ids = bot.skillProjects ?? []
  const named = uniqueBundleNames(
    ids.map((repoId) => {
      const repo = repos.find((entry) => entry.id === repoId)
      return { repoId, repo, name: repo ? repo.displayName.trim() || repo.id : repoId }
    })
  )
  let failed = false
  const read = await Promise.all(
    named.map(async ({ repoId, repo, name }) => {
      if (!repo) {
        return { status: { repoId, name, status: 'missing' as const } }
      }
      if (getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID) {
        return { status: { repoId, name, status: 'remote' as const } }
      }
      const path = join(repo.path, BOT_SHARED_INSTRUCTIONS_FILE)
      const file = await readInstructions(path)
      if (file === 'failed') {
        failed = true
      }
      if (typeof file !== 'object') {
        const status = file === 'absent' ? ('none' as const) : ('unreadable' as const)
        return { status: { repoId, name, status } }
      }
      if (!file.text.trim()) {
        return { status: { repoId, name, status: 'none' as const } }
      }
      return {
        status: { repoId, name, status: 'loaded' as const },
        bundle: { repoId, name, path, text: file.text.trim() }
      }
    })
  )
  return {
    bundles: read.flatMap((entry) => ('bundle' in entry && entry.bundle ? [entry.bundle] : [])),
    statuses: read.map((entry) => entry.status),
    failed
  }
}

/** A running chat's read of its bot's bundles each turn; null when it failed, keeping the last copy. */
export function botTurnSharedRead(
  botById: (botId: string) => Pick<Bot, 'skillProjects'> | undefined,
  repos: () => readonly Repo[]
): (botId: string) => Promise<readonly BotSharedBundle[] | null> {
  return async (botId) => {
    const bot = botById(botId)
    if (!bot) {
      return []
    }
    const read = await readBotSharedBundles(bot, repos())
    return read.failed ? null : read.bundles
  }
}
