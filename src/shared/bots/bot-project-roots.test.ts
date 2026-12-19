import { describe, expect, it } from 'vitest'
import { resolveBotProjectRoots } from './bot-project-roots'

const repos = [
  { id: 'api', displayName: 'acme-api', kind: 'git' as const },
  { id: 'web', displayName: 'acme-web', kind: 'git' as const },
  { id: 'notes', displayName: 'handbook', kind: 'folder' as const },
  {
    id: 'far',
    displayName: 'far-repo',
    kind: 'git' as const,
    executionHostId: 'runtime:box' as const
  }
]
const row = (repoId: string, path: string, isMainWorktree: boolean, branch = 'main') => ({
  id: `${repoId}::${path}`,
  repoId,
  displayName: path,
  branch,
  isMainWorktree
})
const worktreesByRepo = {
  api: [row('api', '/api', true), row('api', '/api-wt', false, 'harbor/fix')],
  web: [row('web', '/web', true)],
  notes: [row('notes', '/notes', true, '')],
  far: [row('far', '/far', true)]
}
const projects = [{ id: 'p1', members: [{ repoId: 'api' }], sourceRepoIds: ['api'] }]

function roots(
  bot: { projectId?: string; skillProjects?: string[] },
  workers: ReturnType<typeof row>[] = []
) {
  return resolveBotProjectRoots({
    bot: { name: 'Harbor', hostId: 'local', ...bot },
    homeWorktreeId: 'folder:home',
    projects,
    projectHostSetups: [{ projectId: 'p1', repoId: 'web' }],
    repos,
    worktreesByRepo,
    workers
  })
}

describe('resolveBotProjectRoots', () => {
  it('lists home, bound then linked main checkouts once, then workers', () => {
    const result = roots({ projectId: 'p1', skillProjects: ['web', 'notes'] }, [
      row('api', '/api-wt', false, 'harbor/fix')
    ])
    expect(result.map((root) => [root.kind, root.worktreeId, root.link, root.hasGit])).toEqual([
      ['home', 'folder:home', null, false],
      ['project', 'api::/api', 'bound', true],
      ['project', 'web::/web', 'bound', true],
      ['project', 'notes::/notes', 'linked', false],
      ['worker', 'api::/api-wt', null, true]
    ])
    expect(result[4]!.name).toBe('harbor/fix')
  })

  it('keeps each bot to its own projects when their repos overlap', () => {
    expect(roots({ skillProjects: ['web'] }).map((root) => root.repoId)).toEqual([null, 'web'])
    expect(roots({ projectId: 'p1' }).map((root) => root.repoId)).toEqual([null, 'api', 'web'])
  })

  it('reads nothing for a project on another host or unknown to this app', () => {
    const result = roots({ skillProjects: ['far', 'gone'] })
    expect(result.map((root) => [root.repoId, root.worktreeId])).toEqual([
      [null, 'folder:home'],
      ['far', null]
    ])
  })
})
