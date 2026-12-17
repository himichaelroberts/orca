// `bots.transplant.import`: a bot moved from another Orca profile. Callable by the local CLI, so an
// agent can run it; what it makes stays inert (paused, automations off, no turns) until the owner
// unpauses the bot in Orca. No parameter changes that.
import { BotTransplantImport } from '../../../../shared/rpc-contract/bots-transplant-params'
import { getProfileUserDataPath } from '../../../orca-profiles/profile-storage-paths'
import { botsRootFolder } from '../../../bots/bot-home'
import { BotTransplantImportError } from '../../../bots/transplant/bot-transplant-bundle-read'
import { importBotTransplant } from '../../../bots/transplant/bot-transplant-import'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { defineMethod, InvalidArgumentError } from '../core'

function transplantDeps(runtime: OrcaRuntimeService) {
  const store = runtime.requireStore()
  const { listAutomations, createAutomation } = store
  if (!listAutomations || !createAutomation) {
    throw new InvalidArgumentError('This Orca keeps no automations; a bot cannot be imported here.')
  }
  return {
    userDataPath: getProfileUserDataPath(),
    botsRoot: botsRootFolder(),
    bots: () => runtime.bots.list(),
    repos: () => store.getRepos(),
    automations: () => listAutomations.call(store),
    createBot: runtime.bots.createTransplanted,
    createAutomation: (input: Parameters<typeof createAutomation>[0], id: string) => {
      createAutomation.call(store, input, { id })
    },
    items: () => runtime.botItems.store(false),
    work: runtime.botWork,
    seedLookAround: (botId: string, state: unknown) => runtime.lookAround.seed(botId, state)
  }
}

export const BOT_TRANSPLANT_IMPORT_METHOD = defineMethod({
  name: 'bots.transplant.import',
  permission: 'workspace',
  share: 'not-shared',
  params: BotTransplantImport,
  handler: async ({ bundlePath, dryRun }, { runtime, caller }) => {
    runtime.bots.assertEnabled()
    // The bundle is a path on this computer: a paired device names files it cannot see.
    if (caller?.kind === 'paired-device') {
      throw new InvalidArgumentError('Import a bot from the computer that holds its bundle.')
    }
    try {
      return await importBotTransplant(transplantDeps(runtime), bundlePath, dryRun === true)
    } catch (error) {
      if (error instanceof BotTransplantImportError) {
        throw new InvalidArgumentError(error.message)
      }
      throw error
    }
  }
})
