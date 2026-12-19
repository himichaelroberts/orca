import { describe, expect, it } from 'vitest'
import { botItemWorkspace, botRemovedWorkerRows, resolveBotProjectRoots } from './bot-project-roots'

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

describe('botRemovedWorkerRows', () => {
  const pr = (
    worktreeId: string,
    state: 'open' | 'draft' | 'merged' | 'closed',
    number: number
  ) => ({
    shown: true as const,
    ref: `acme/api#${number}`,
    number,
    url: `https://github.com/acme/api/pull/${number}`,
    state,
    checks: null,
    review: null,
    checkedAt: null,
    worktreeId
  })
  const dispatch = (p: ReturnType<typeof pr>) => ({
    kind: 'dispatch' as const,
    ref: `d-${p.number}`,
    latest: null,
    title: null,
    state: 'completed' as const,
    host: null,
    startedAt: null,
    settledAt: null,
    report: null,
    pr: p
  })

  it('keeps a gone worker until its PR merges or closes, once per worktree', () => {
    const items = [
      {
        number: 204,
        links: [dispatch(pr('wt-gone', 'open', 801)), dispatch(pr('wt-live', 'open', 802))]
      },
      {
        number: 205,
        links: [dispatch(pr('wt-merged', 'merged', 803)), dispatch(pr('wt-gone', 'open', 801))]
      },
      {
        number: 206,
        links: [dispatch(pr('wt-closed', 'closed', 804)), dispatch(pr('wt-draft', 'draft', 805))]
      }
    ]
    expect(
      botRemovedWorkerRows(items, new Set(['wt-live'])).map((row) => [
        row.worktreeId,
        row.itemNumber,
        row.pr.number
      ])
    ).toEqual([
      ['wt-gone', 204, 801],
      ['wt-draft', 206, 805]
    ])
  })

  it("finds an item's worktree through the chain's newest Dispatch, a live one first", () => {
    const gone = { ...dispatch(pr('wt-old', 'open', 810)), ref: 'd-old' }
    const continued = { ...dispatch(pr('wt-x', 'open', 811)), ref: 'd-first', latest: 'd-next' }
    const workers = [
      {
        dispatchId: 'd-next',
        worktreeId: 'wt-new',
        branch: 'harbor/fix',
        hostId: 'runtime:box',
        state: 'running' as const
      }
    ]
    const live = new Set(['wt-new'])
    expect(botItemWorkspace([continued, gone], workers, (id) => live.has(id))).toEqual({
      worktreeId: 'wt-new',
      branch: 'harbor/fix',
      hostId: 'runtime:box',
      status: 'live',
      pr: { number: 811, url: 'https://github.com/acme/api/pull/811' }
    })
    expect(botItemWorkspace([gone], [], () => false)?.status).toBe('removed')
    // Still running where this window can't see its worktree: never claimed removed.
    expect(botItemWorkspace([continued, gone], workers, () => false)?.status).toBe('unreachable')
    expect(botItemWorkspace([{ ...gone, neverStarted: true as const }], [], () => false)).toBeNull()
  })
})
