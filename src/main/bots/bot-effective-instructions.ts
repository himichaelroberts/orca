// What a bot's next new chat is told, section by section with where each came from, for
// `orca bot instructions` and Bot Settings: the same assembly a launch uses.
import type { Bot } from '../../shared/bot-types'
import type { Repo } from '../../shared/repository/repo-types'
import type {
  BotEffectiveInstructions,
  BotInstructionSection
} from '../../shared/bots/bot-shared-instructions'
import { findBotInstructionConflicts } from '../../shared/bots/bot-instruction-conflicts'
import { linkedSkillsSection } from '../native-chat/native-chat-skill-roots'
import { botHomeFolder, localBotHomeFilesystem } from './bot-home'
import { botPreambleSections, readBotHomeFiles } from './bot-preamble'
import { readBotSharedBundles } from './bot-shared-instructions'
import { linkedSkillListing } from './bot-skill-projects'
import {
  getBotProjectDisabledSkills,
  mergeBotEffectiveSkillRepoIds,
  type BotProjectRuntimeEnvStore
} from './bot-project-runtime-env'
import { buildBotBoundProjectInstructions } from './bot-project-session-context'

export async function botEffectiveInstructions(
  bot: Bot,
  repos: readonly Repo[],
  store: BotProjectRuntimeEnvStore,
  folder: string = botHomeFolder(bot)
): Promise<BotEffectiveInstructions> {
  const skillIds = mergeBotEffectiveSkillRepoIds(bot, store)
  const [files, shared, skills, project] = await Promise.all([
    readBotHomeFiles(localBotHomeFilesystem, folder),
    readBotSharedBundles(bot, repos),
    linkedSkillListing(skillIds, repos, getBotProjectDisabledSkills(bot, store)),
    buildBotBoundProjectInstructions(bot, store)
  ])
  const skillsText = linkedSkillsSection(skills, [], true)
  const sections: BotInstructionSection[] = [
    ...botPreambleSections({
      name: bot.name,
      agent: bot.agent,
      ...files,
      shared: shared.bundles,
      folder
    }),
    ...(skillsText
      ? [
          {
            source: 'linked-skills' as const,
            label: 'Skills from linked projects',
            text: skillsText
          }
        ]
      : []),
    ...(project ? [{ source: 'project' as const, label: 'Bound Project', text: project }] : [])
  ]
  return {
    bot: { id: bot.id, name: bot.name, agent: bot.agent },
    sections,
    bundles: shared.statuses,
    conflicts: findBotInstructionConflicts(shared.bundles, files.soul)
  }
}
