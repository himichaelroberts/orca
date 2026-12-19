import { botItemLinksOnePerChain, type BotItem, type BotItemLinkView } from './bot-items'
import type { BotChatTreeWorker } from './bot-chat-tree'
import type { Bot } from './bot-record-schemas'
import type { Project, ProjectHostSetup } from '../project/project-types'
import type { Repo } from '../repository/repo-types'
import type { Worktree } from '../worktree/types'
import { getRepoExecutionHostId, type ExecutionHostId } from '../execution-host/execution-host'
import { isGitRepoKind } from '../repository/repo-kind'

/** A place the bot's Project tab can show: its home, a bound or linked project's main checkout, or a worker. */
export type BotProjectRoot = {
  key: string
  kind: 'home' | 'project' | 'worker'
  /** Null when the project has no checkout on the bot's host, so nothing can be read. */
  worktreeId: string | null
  executionHostId: ExecutionHostId
  repoId: string | null
  name: string
  /** Bound comes from the bot's Project, linked from its skill projects. */
  link: 'bound' | 'linked' | null
  hasGit: boolean
}

type ProjectRow = Pick<Project, 'id' | 'sourceRepoIds'> & {
  members?: readonly { repoId?: string | null }[]
}
type RepoRow = Pick<Repo, 'id' | 'displayName' | 'kind' | 'connectionId' | 'executionHostId'>
type WorktreeRow = Pick<
  Worktree,
  'id' | 'repoId' | 'displayName' | 'branch' | 'isMainWorktree' | 'hostId'
>

/** The bound project's member, source and host-setup repos, then linked ones, without repeats. */
export function botProjectRepoIds(
  bot: Pick<Bot, 'projectId' | 'skillProjects'>,
  projects: readonly ProjectRow[],
  projectHostSetups: readonly Pick<ProjectHostSetup, 'projectId' | 'repoId'>[]
): { repoId: string; link: 'bound' | 'linked' }[] {
  const out: { repoId: string; link: 'bound' | 'linked' }[] = []
  const seen = new Set<string>()
  const add = (repoId: string | null | undefined, link: 'bound' | 'linked'): void => {
    const id = repoId?.trim()
    if (id && !seen.has(id)) {
      seen.add(id)
      out.push({ repoId: id, link })
    }
  }
  const project = bot.projectId ? projects.find((entry) => entry.id === bot.projectId) : undefined
  if (project) {
    for (const member of project.members ?? []) {
      add(member.repoId, 'bound')
    }
    for (const repoId of project.sourceRepoIds ?? []) {
      add(repoId, 'bound')
    }
    for (const setup of projectHostSetups) {
      if (setup.projectId === project.id) {
        add(setup.repoId, 'bound')
      }
    }
  }
  for (const repoId of bot.skillProjects ?? []) {
    add(repoId, 'linked')
  }
  return out
}

/** Home first, then projects, then workers; a project off the bot's host or with no checkout keeps a row with no worktree. */
export function resolveBotProjectRoots(args: {
  /** A paired server's bot names that server, not `local`. */
  bot: Pick<Bot, 'projectId' | 'skillProjects' | 'name'> & { hostId: ExecutionHostId }
  homeWorktreeId: string
  projects: readonly ProjectRow[]
  projectHostSetups: readonly Pick<ProjectHostSetup, 'projectId' | 'repoId'>[]
  repos: readonly RepoRow[]
  worktreesByRepo: Readonly<Record<string, readonly WorktreeRow[] | undefined>>
  workers: readonly WorktreeRow[]
}): BotProjectRoot[] {
  const { bot } = args
  const roots: BotProjectRoot[] = [
    {
      key: `home:${args.homeWorktreeId}`,
      kind: 'home',
      worktreeId: args.homeWorktreeId,
      executionHostId: bot.hostId,
      repoId: null,
      name: bot.name,
      link: null,
      hasGit: false
    }
  ]
  const reposById = new Map(args.repos.map((repo) => [repo.id, repo]))
  for (const { repoId, link } of botProjectRepoIds(bot, args.projects, args.projectHostSetups)) {
    const repo = reposById.get(repoId)
    if (!repo) {
      continue
    }
    const onBotHost = getRepoExecutionHostId(repo) === bot.hostId
    // A folder project's one row is its folder, which the catalog marks main.
    const checkout = onBotHost
      ? (args.worktreesByRepo[repoId] ?? []).find((row) => row.isMainWorktree)
      : undefined
    roots.push({
      key: `project:${repoId}`,
      kind: 'project',
      worktreeId: checkout?.id ?? null,
      executionHostId: bot.hostId,
      repoId,
      name: repo.displayName,
      link,
      hasGit: isGitRepoKind(repo)
    })
  }
  for (const worker of args.workers) {
    const repo = reposById.get(worker.repoId)
    roots.push({
      key: `worker:${worker.id}`,
      kind: 'worker',
      worktreeId: worker.id,
      executionHostId: worker.hostId ?? bot.hostId,
      repoId: worker.repoId,
      name: worker.branch || worker.displayName,
      link: null,
      hasGit: repo ? isGitRepoKind(repo) : true
    })
  }
  return roots
}

/** A finished worker whose worktree is gone, kept beside the live ones until its PR merges or closes. */
export type BotRemovedWorkerRow = {
  key: string
  worktreeId: string
  itemNumber: number
  pr: { number: number; url: string; state: 'open' | 'draft'; title: string | null }
}

/** From the bot's items: each worker PR read for a worktree that no longer exists, while still open. */
export function botRemovedWorkerRows(
  items: readonly Pick<BotItem, 'number' | 'links'>[],
  liveWorktreeIds: ReadonlySet<string>
): BotRemovedWorkerRow[] {
  const rows = new Map<string, BotRemovedWorkerRow>()
  for (const item of items) {
    for (const link of item.links) {
      const pr = link.kind === 'dispatch' ? link.pr : null
      const worktreeId = pr?.shown ? pr.worktreeId : null
      if (
        !pr?.shown ||
        !worktreeId ||
        liveWorktreeIds.has(worktreeId) ||
        rows.has(worktreeId) ||
        (pr.state !== 'open' && pr.state !== 'draft')
      ) {
        continue
      }
      rows.set(worktreeId, {
        key: `removed:${worktreeId}`,
        worktreeId,
        itemNumber: item.number,
        pr: { number: pr.number, url: pr.url, state: pr.state, title: pr.title ?? null }
      })
    }
  }
  return [...rows.values()]
}

/** The worktree an item's Workspace section shows: its worker's, found through its Dispatch links. */
export type BotItemWorkspace = {
  worktreeId: string
  branch: string | null
  /** `runtime:<id>` when the worker runs on another paired computer. */
  hostId: string | null
  /** `unreachable`: its worker hasn't finished but this window holds no worktree for it (another
   *  computer's, not read yet); `removed` only once the worker finished or is no longer listed. */
  status: 'live' | 'unreachable' | 'removed'
  pr: { number: number; url: string } | null
}

/** A live worker wins; a link with no known worktree (not started, or no worker read yet with no PR) is
 *  skipped. Null when no linked worker has a worktree. */
export function botItemWorkspace(
  links: readonly BotItemLinkView[],
  workers: readonly Pick<
    BotChatTreeWorker,
    'dispatchId' | 'worktreeId' | 'branch' | 'hostId' | 'state'
  >[],
  isLive: (worktreeId: string) => boolean
): BotItemWorkspace | null {
  const found = botItemLinksOnePerChain(links).flatMap((link): BotItemWorkspace[] => {
    if (link.kind !== 'dispatch' || link.neverStarted) {
      return []
    }
    const worker = workers.find(
      (entry) =>
        entry.dispatchId !== undefined &&
        (entry.dispatchId === link.latest || entry.dispatchId === link.ref)
    )
    const pr = link.pr?.shown ? link.pr : null
    const worktreeId = worker?.worktreeId ?? pr?.worktreeId ?? null
    if (!worktreeId) {
      return []
    }
    const finished = !worker || worker.state === 'done' || worker.state === 'failed'
    return [
      {
        worktreeId,
        branch: worker?.branch ?? null,
        hostId: worker?.hostId ?? null,
        status: isLive(worktreeId) ? 'live' : finished ? 'removed' : 'unreachable',
        pr: pr ? { number: pr.number, url: pr.url } : null
      }
    ]
  })
  return (
    found.find((entry) => entry.status === 'live') ??
    found.find((entry) => entry.status === 'unreachable') ??
    found.at(-1) ??
    null
  )
}
