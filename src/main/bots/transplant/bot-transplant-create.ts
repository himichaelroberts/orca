// Saves a bot moved here from another profile, in the controller's queue: its home folder and workspace
// made as any bot's are, the record kept as it was except where this profile differs. It is saved paused
// and nothing here starts a turn; only the owner's unpause makes it act.
import type { Bot } from '../../../shared/bot-types'
import { persistBotStore, type BotStore } from '../bot-controller-store'
import type { BotControllerDependencies } from '../bot-controller'
import { makeBotsHome } from '../bot-home-workspace'
import { BotTransplantImportError } from './bot-transplant-bundle-read'

type CreateDeps = Pick<
  BotControllerDependencies,
  'botsRoot' | 'filesystem' | 'createFolderWorkspace'
>

export type BotTransplantCreateRequest = {
  /** Validated, with this profile's values except its home, which the create fills in. */
  bot: Bot
  /** Copies the bundle's home into the reserved folder before the workspace is made. */
  fill: (path: string) => Promise<void>
}

export function botTransplantCreation(input: {
  queue: <T>(work: (store: BotStore) => Promise<T>) => Promise<T>
  /** Read at call time: the controller's fields initialize before its constructor sets them. */
  deps: () => CreateDeps
  notify: () => void
}): (request: BotTransplantCreateRequest) => Promise<Bot> {
  return (request) =>
    input.queue(async (store) => {
      const bots = store.getBotsIncludingPending?.() ?? store.getBots()
      if (bots.some((bot) => bot.id === request.bot.id)) {
        throw new BotTransplantImportError(`A bot with id ${request.bot.id} is already here.`)
      }
      if (bots.some((bot) => bot.name.toLowerCase() === request.bot.name.toLowerCase())) {
        throw new BotTransplantImportError(`A bot named ${request.bot.name} is already here.`)
      }
      const home = await makeBotsHome(
        input.deps(),
        store,
        request.bot.folder,
        request.bot.name,
        request.bot.agent,
        (path) => request.fill(path),
        true
      )
      const bot: Bot = { ...request.bot, ...home, paused: true, updatedAt: Date.now() }
      store.saveBot(bot)
      await persistBotStore(store)
      input.notify()
      return bot
    })
}
