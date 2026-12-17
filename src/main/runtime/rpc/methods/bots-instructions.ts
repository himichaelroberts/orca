// `orca bot instructions`, `orca bot link` and `unlink`: a bot's effective instructions, and the
// same linked-project list Settings › Bots › Skills › Link a project changes.
import { BOT_MAX_SKILL_PROJECTS, type Bot } from '../../../../shared/bot-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  BotInstructionsRead,
  BotSkillProjectLink
} from '../../../../shared/rpc-contract/bots-params'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import { botEffectiveInstructions } from '../../../bots/bot-effective-instructions'
import { relinkBotSkills } from '../../../bots/bot-skill-projects'
import {
  getBotProjectDisabledSkills,
  mergeBotEffectiveSkillRepoIds,
  type BotProjectRuntimeEnvStore
} from '../../../bots/bot-project-runtime-env'
import { botShareScopeOf } from '../../../bots/team-share/bot-share-chats'
import { namedOrCallerBot } from './bots-caller-bot'
import { storedNameMatcher } from '../../../../shared/text/typed-name-normalization'
import { runtimePathsEqual } from '../../workspaces/catalog/runtime-worktree-path-identity'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../core'

function projectStore(context: RpcContext, repos: readonly Repo[]): BotProjectRuntimeEnvStore {
  return {
    getRepo: (repoId: string) => repos.find((entry) => entry.id === repoId),
    getProjects: () => context.runtime.listProjects(),
    getProjectHostSetups: () => context.runtime.listVisibleProjectHostSetups()
  }
}

/** The repo a selector names, by the grammar `--repo` uses (id, `name:`, `path:`, or any of them);
 *  its exact id first, so a linked id that no longer resolves still unlinks. */
function resolveProject(selector: string, repos: readonly Repo[]): Repo {
  const key = selector.trim()
  const byId = repos.find((repo) => repo.id === key || `id:${repo.id}` === key)
  if (byId) {
    return byId
  }
  const named = key.startsWith('name:') ? storedNameMatcher(key.slice(5)) : null
  const matchesName = storedNameMatcher(key)
  const matches = repos.filter((repo) =>
    named
      ? named(repo.displayName)
      : key.startsWith('path:')
        ? runtimePathsEqual(repo.path, key.slice(5))
        : runtimePathsEqual(repo.path, key) || matchesName(repo.displayName)
  )
  if (matches.length > 1) {
    throw new InvalidArgumentError(
      `More than one project matches ${selector}; pass its id from \`orca repo list\`.`
    )
  }
  if (matches.length === 0) {
    throw new InvalidArgumentError(`No project matches ${selector}; see \`orca repo list\`.`)
  }
  return matches[0]
}

/** Who may change a bot's links: its owner's Orca or an agent on it, never a teammate's Orca. */
function linkableBot(params: { botId?: string; callerSessionId?: string }, context: RpcContext) {
  if (botShareScopeOf(context)) {
    throw new InvalidArgumentError('Only the owner links projects to a bot.')
  }
  return namedOrCallerBot(params, context).bot
}

async function changeLinks(
  context: RpcContext,
  bot: Bot,
  change: (ids: readonly string[]) => string[]
): Promise<Bot> {
  // Changed inside the store's update, so two links at once can't lose one.
  const updated = await context.runtime.bots.update(bot.id, (current) => {
    const ids = current.skillProjects ?? []
    const next = change(ids)
    return next.length === ids.length && next.every((id, i) => id === ids[i])
      ? null
      : { skillProjects: next }
  })
  const repos = context.runtime.listRepos()
  const store = projectStore(context, repos)
  await relinkBotSkills(
    { ...updated, skillProjects: mergeBotEffectiveSkillRepoIds(updated, store) },
    repos,
    getBotProjectDisabledSkills(updated, store)
  )
  return updated
}

const READ_METHOD = defineMethod({
  // SOUL.md and MEMORY.md are the owner's: never served to a teammate's Orca.
  name: 'bots.instructions',
  permission: 'workspace',
  share: 'not-shared',
  params: BotInstructionsRead,
  handler: async (params, context) => {
    const { bot } = namedOrCallerBot(params, context)
    const repos = context.runtime.listRepos()
    return botEffectiveInstructions(bot, repos, projectStore(context, repos))
  }
})

export const BOT_LINK_METHOD = defineMethod({
  name: 'bots.skillProjects.link',
  permission: 'workspace',
  share: 'not-shared',
  params: BotSkillProjectLink,
  handler: async (params, context) => {
    const bot = linkableBot(params, context)
    const repo = resolveProject(params.project, context.runtime.listRepos())
    if (getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID) {
      throw new InvalidArgumentError(
        `${repo.displayName} is on another computer; a bot loads skills and shared instructions only from projects on its own.`
      )
    }
    let already = false
    const updated = await changeLinks(context, bot, (ids) => {
      already = ids.includes(repo.id)
      if (already) {
        return [...ids]
      }
      if (ids.length >= BOT_MAX_SKILL_PROJECTS) {
        throw new InvalidArgumentError(
          `${bot.name} already links ${BOT_MAX_SKILL_PROJECTS} projects, the most a bot can.`
        )
      }
      return [...ids, repo.id]
    })
    return {
      bot: { id: updated.id, name: updated.name },
      project: { id: repo.id, name: repo.displayName },
      changed: !already,
      skillProjects: updated.skillProjects ?? []
    }
  }
})

export const BOT_UNLINK_METHOD = defineMethod({
  name: 'bots.skillProjects.unlink',
  permission: 'workspace',
  share: 'not-shared',
  params: BotSkillProjectLink,
  handler: async (params, context) => {
    const bot = linkableBot(params, context)
    const repos = context.runtime.listRepos()
    const linkedId = (bot.skillProjects ?? []).includes(params.project.trim())
      ? params.project.trim()
      : resolveProject(params.project, repos).id
    let had = false
    const updated = await changeLinks(context, bot, (ids) => {
      had = ids.includes(linkedId)
      return ids.filter((id) => id !== linkedId)
    })
    const name = repos.find((repo) => repo.id === linkedId)?.displayName ?? linkedId
    return {
      bot: { id: updated.id, name: updated.name },
      project: { id: linkedId, name },
      changed: had,
      skillProjects: updated.skillProjects ?? []
    }
  }
})

export const BOT_INSTRUCTIONS_METHODS = [READ_METHOD, BOT_LINK_METHOD, BOT_UNLINK_METHOD]
