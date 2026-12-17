import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const BOT_TRANSPLANT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'transplant', 'export'],
    summary: 'Copy one bot out of an Orca profile folder into a bundle, without opening either app',
    usage:
      'orca bot transplant export --from-profile <dir> --bot <name|id> --out <dir> [--profile-id <id>] [--claude-projects <dir>]... [--codex-sessions <dir>]... [--json]',
    allowedFlags: [
      ...LOCAL_COMMAND_FLAGS,
      'from-profile',
      'bot',
      'out',
      'profile-id',
      'claude-projects',
      'codex-sessions'
    ],
    repeatableFlags: ['claude-projects', 'codex-sessions'],
    notes: [
      '--from-profile is the source app’s profile folder, e.g. ~/Library/Application Support/orca. Its databases are read through read-only connections and online backups, so the source app can keep running. Nothing in it is written.',
      'Pause the bot and let its chats go idle first: the bot’s databases are saved a moment apart, and a turn in flight can leave them out of step.',
      'The bundle holds the bot record, its home folder workspace, automations, items and their events, work log, look-around and memory history, linked skills, the home folder, the files its items cite, and a copy of each chat’s Claude transcript or Codex rollout.',
      '--claude-projects and --codex-sessions default to ~/.claude/projects and ~/.codex/sessions; repeat them to search more homes. --out must not exist yet.'
    ],
    examples: [
      'orca bot transplant export --from-profile ~/Library/Application\\ Support/orca --bot Sounder --out ~/sounder-bundle'
    ]
  }
]
