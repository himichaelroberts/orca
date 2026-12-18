import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

const PR_NOTES = [
  "Run from a bot's chat. Orca records the post as this agent's before it reaches GitHub, so its webhook never wakes you on your own words, while your owner's comments from the same GitHub account still do.",
  'Use these instead of `gh pr comment`, `gh pr review` or `gh api` for anything you post on a pull request you own; a post Orca did not see can wake you as if your owner wrote it.',
  'Each text flag has a -file twin that reads a file or - (stdin), so quotes and backticks need no escaping.'
]
const TEXT_FLAGS = ['pr', 'text', 'text-file']

export const BOT_PR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'pr', 'comment'],
    hidden: true,
    summary: 'Comment on a pull request as yourself',
    usage: 'orca bot pr comment <owner/repo#n> --text <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...TEXT_FLAGS],
    positionalArgs: ['pr'],
    notes: PR_NOTES
  },
  {
    path: ['bot', 'pr', 'reply'],
    hidden: true,
    summary: 'Reply in a pull request review thread',
    usage: 'orca bot pr reply <owner/repo#n> --to <review comment id> --text <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...TEXT_FLAGS, 'to'],
    positionalArgs: ['pr'],
    notes: [
      ...PR_NOTES,
      '--to is the id of the review comment that starts or belongs to the thread, as `gh api repos/<owner>/<repo>/pulls/<n>/comments` lists it.'
    ]
  },
  {
    path: ['bot', 'pr', 'review'],
    hidden: true,
    summary: 'Submit a COMMENT review on a pull request',
    usage: 'orca bot pr review <owner/repo#n> --text <text> [--event COMMENT] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...TEXT_FLAGS, 'event'],
    positionalArgs: ['pr'],
    notes: [
      ...PR_NOTES,
      'Agents can only comment: Orca refuses APPROVE and REQUEST_CHANGES from any agent, so approving or requesting changes stays with people. When you would decide, say so in the review text or tell your owner.'
    ]
  }
]
