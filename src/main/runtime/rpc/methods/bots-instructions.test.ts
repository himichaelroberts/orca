import { describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { RpcContext } from '../core'
import { BOT_LINK_METHOD, BOT_UNLINK_METHOD } from './bots-instructions'

const relink = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../../bots/bot-skill-projects', () => ({ relinkBotSkills: relink }))

const repo = (id: string, displayName: string, extra: Partial<Repo> = {}): Repo => ({
  id,
  path: `/p/${id}`,
  displayName,
  badgeColor: '#737373',
  addedAt: 1,
  ...extra
})

const REPOS = [
  repo('r-conv', 'Conventions'),
  repo('r-rel', 'Release tools'),
  repo('r-far', 'Far', { executionHostId: 'ssh:box' })
]

function host(skillProjects?: string[], teammate = false) {
  let ids = skillProjects
  const bot = () => ({ id: 'bot:scout', name: 'Scout', agent: 'claude', skillProjects: ids })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handlers read only these runtime members and the caller scope's kind.
  const context = {
    ...(teammate ? { callerScope: { kind: 'bot-share' } } : {}),
    runtime: {
      bots: {
        assertEnabled: () => {},
        list: () => [bot()],
        update: async (_id: string, edit: (current: Bot) => Partial<Bot> | null) => {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the edit reads only skillProjects.
          ids = edit(bot() as Bot)?.skillProjects ?? ids
          return bot()
        }
      },
      listRepos: () => REPOS,
      listProjects: () => [],
      listVisibleProjectHostSetups: () => []
    }
  } as unknown as RpcContext
  const call = (name: 'link' | 'unlink', project: string) =>
    (name === 'link' ? BOT_LINK_METHOD : BOT_UNLINK_METHOD).handler(
      { botId: 'bot:scout', project },
      context
    )
  return { call, ids: () => ids }
}

describe('bot link and unlink', () => {
  it('appends by id, name or path in link order, idempotently, and relinks', async () => {
    const { call, ids } = host()
    expect((await call('link', 'Release tools')).changed).toBe(true)
    expect((await call('link', '/p/r-conv')).skillProjects).toEqual(['r-rel', 'r-conv'])
    expect((await call('link', 'r-conv')).changed).toBe(false)
    expect(ids()).toEqual(['r-rel', 'r-conv'])
    expect(relink).toHaveBeenCalled()

    expect((await call('unlink', 'conventions')).skillProjects).toEqual(['r-rel'])
    expect((await call('unlink', 'conventions')).changed).toBe(false)
  })

  it('unlinks an id Orca no longer has, and refuses remote, unknown and teammate links', async () => {
    const { call, ids } = host(['r-gone', 'r-conv'])
    expect((await call('unlink', 'r-gone')).skillProjects).toEqual(['r-conv'])
    await expect(call('link', 'Far')).rejects.toThrow(/another computer/)
    await expect(call('link', 'nope')).rejects.toThrow(/No project matches/)
    const teammate = host([], true)
    await expect(teammate.call('link', 'r-conv')).rejects.toThrow(/owner/)
    expect(ids()).toEqual(['r-conv'])
  })

  it('stops at the cap', async () => {
    const full = Array.from({ length: 20 }, (_, i) => `r-${i}`)
    const { call } = host(full)
    await expect(call('link', 'r-conv')).rejects.toThrow(/20 projects/)
  })
})
