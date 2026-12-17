import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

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
  },
  {
    path: ['bot', 'transplant', 'import'],
    summary: 'Bring a bot exported with `orca bot transplant export` into the running Orca, paused',
    usage: 'orca bot transplant import --bundle <dir> [--dry-run] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bundle', 'dry-run'],
    notes: [
      'Run --dry-run first: it checks every file in the bundle against its manifest and lists the blockers and the paths it will rewrite, and writes nothing.',
      'The bot arrives paused, its automations off, and no chat sent a turn. Only its owner unpausing it in Orca makes it act; no flag here changes that.',
      'Its tabbed chats (the role chats) open here on their Claude or Codex conversation under new ids, without a turn; its other chats stay with the source as history.',
      'Connections (GitHub, Slack, Linear, Discord, Telegram, Lark) and shares are not brought; the report lists what to set up again.'
    ],
    examples: [
      'orca bot transplant import --bundle ~/sounder-bundle --dry-run',
      'orca bot transplant import --bundle ~/sounder-bundle'
    ]
  },
  {
    path: ['bot', 'transplant', 'doctor'],
    summary:
      'List what is left before a transplanted bot can take over: sign-ins, and whether its source copy could still act',
    usage:
      'orca bot transplant doctor --bot <name|id> [--from-profile <dir>] [--profile-id <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bot', 'from-profile', 'profile-id'],
    notes: [
      'Checks the bot here: paused, automations on, chats and Home chat, and this Orca’s Orca Cloud sign-in.',
      'With --from-profile, also reads the source profile through a read-only snapshot. It lists each connection the source copy had that this one lacks, and warns while the source copy is unpaused or has automations on.',
      'It changes nothing in either profile.'
    ],
    examples: [
      'orca bot transplant doctor --bot Sounder --from-profile ~/Library/Application\\ Support/orca'
    ]
  }
]
