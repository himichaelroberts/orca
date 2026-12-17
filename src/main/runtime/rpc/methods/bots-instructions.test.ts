import { describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { RpcContext } from '../core'
import { BOT_INSTRUCTIONS_METHODS } from './bots-instructions'

const relink = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../../bots/bot-skill-projects', () => ({ relinkBotSkills: relink }))

const method = (name: string) => {
  const found = BOT_INSTRUCTIONS_METHODS.find((entry) => entry.name === name)
  if (!found) {
    throw new Error(name)
  }
  return found
}

function host(skillProjects?: string[], callerScope?: RpcContext['callerScope']) {
  let bot = { id: 'bot:scout', name: 'Scout', agent: 'claude', skillProjects } as Bot
  const repos = [
    { id: 'r-conv', path: '/p/conventions', displayName: 'Conventions' },
    { id: 'r-rel', path: '/p/release', displayName: 'Release tools' },
    { id: 'r-far', path: '/p/far', displayName: 'Far', executionHostId: 'ssh:box' }
  ] as Repo[]
  const context = {
    callerScope,
    runtime: {
      bots: {
        assertEnabled: () => {},
        list: () => [bot],
        update: async (_id: string, edit: (current: Bot) => Partial<Bot> | null) => {
          bot = { ...bot, ...edit(bot) }
          return bot
        }
      },
      listRepos: () => repos,
      listProjects: () => [],
      listVisibleProjectHostSetups: () => []
    }
  } as unknown as RpcContext
  const call = (name: string, project: string) =>
    method(name).handler(
      method(name).params.parse({ botId: 'bot:scout', project }) as never,
      context
    ) as Promise<{ changed: boolean; skillProjects: string[] }>
  return { call, bot: () => bot }
}

describe('bot link and unlink', () => {
  it('appends by id, name or path in link order, idempotently, and relinks', async () => {
    const { call, bot } = host()
    expect((await call('bots.skillProjects.link', 'Release tools')).changed).toBe(true)
    expect((await call('bots.skillProjects.link', '/p/conventions')).skillProjects).toEqual([
      'r-rel',
      'r-conv'
    ])
    expect((await call('bots.skillProjects.link', 'r-conv')).changed).toBe(false)
    expect(bot().skillProjects).toEqual(['r-rel', 'r-conv'])
    expect(relink).toHaveBeenCalled()

    expect((await call('bots.skillProjects.unlink', 'conventions')).skillProjects).toEqual([
      'r-rel'
    ])
    expect((await call('bots.skillProjects.unlink', 'conventions')).changed).toBe(false)
  })

  it('unlinks an id Orca no longer has, and refuses remote, unknown and teammate links', async () => {
    const { call, bot } = host(['r-gone', 'r-conv'])
    expect((await call('bots.skillProjects.unlink', 'r-gone')).skillProjects).toEqual(['r-conv'])
    await expect(call('bots.skillProjects.link', 'Far')).rejects.toThrow(/another computer/)
    await expect(call('bots.skillProjects.link', 'nope')).rejects.toThrow(/No project matches/)
    const teammate = host([], { kind: 'bot-share' } as RpcContext['callerScope'])
    await expect(teammate.call('bots.skillProjects.link', 'r-conv')).rejects.toThrow(/owner/)
    expect(bot().skillProjects).toEqual(['r-conv'])
  })

  it('stops at the cap', async () => {
    const full = Array.from({ length: 20 }, (_, i) => `r-${i}`)
    const { call } = host(full)
    await expect(call('bots.skillProjects.link', 'r-conv')).rejects.toThrow(/20 projects/)
  })
})
