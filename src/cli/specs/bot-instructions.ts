import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const BOT_INSTRUCTIONS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'instructions'],
    summary:
      "Print a bot's effective instructions: Orca's, its linked shared bundles, SOUL.md and MEMORY.md, in the order a new chat gets them",
    usage: 'orca bot instructions [--bot <name>] [--sources] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bot', 'sources'],
    booleanFlags: ['sources'],
    notes: [
      "Run from a bot's chat it prints that bot's; --bot names another.",
      '--sources puts a source line (Orca, Shared: <project>, SOUL.md, MEMORY.md, with the file path) above each section and lists each linked project with whether its instruction file loaded.',
      "Order: Orca Tools, then each linked project's .agents/INSTRUCTIONS.md as `## Shared: <project>` in link order, then SOUL.md, MEMORY.md and Orca Rules. SOUL.md wins over a shared bundle, a later bundle over an earlier one, and Orca Rules that say they apply even where SOUL.md asks still override.",
      'Possible conflicts lists any shared section whose heading or text SOUL.md repeats.'
    ]
  },
  {
    path: ['bot', 'link'],
    summary: "Link a project to a bot: its skills and its shared instructions join the bot's chats",
    usage: 'orca bot link --project <selector> [--bot <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bot', 'project'],
    notes: [
      'The same list as Settings › Bots › Skills › Link a project. --project takes a project id, name or path, as `orca repo list` shows them.',
      "The bot loads the project's .agents/skills (else .claude/skills) and its .agents/INSTRUCTIONS.md, which every chat of the bot gets as an always-on `## Shared: <project>` section. Running chats get the change on their next turn.",
      'Only projects on the computer the bot lives on, up to 20 per bot. Linking one already linked changes nothing.'
    ]
  },
  {
    path: ['bot', 'unlink'],
    summary:
      "Unlink a project from a bot: its skills and shared instructions leave the bot's chats",
    usage: 'orca bot unlink --project <selector> [--bot <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bot', 'project'],
    notes: [
      '--project takes the id `orca bot instructions --sources` or `orca repo list` shows, or a name or path; an id unlinks even a project Orca no longer has.',
      'Running chats hear on their next turn that the bundle no longer applies.'
    ]
  }
]
