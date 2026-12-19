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
