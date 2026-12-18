import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

const PR_NOTES = [
  'Agents never submit pull request reviews: Orca refuses approving, requesting changes and reviewing, which stay with people. Say what you would decide in a comment, or tell your owner.',
  "Run from a bot's chat. Orca records the post as this agent's before it reaches GitHub, so its webhook never wakes you on your own words, while your owner's comments from the same GitHub account still do.",
  'Use these instead of `gh pr comment` or `gh api` for anything you post on a pull request you own, and never `gh pr review`; a post Orca did not see can wake you as if your owner wrote it.',
  'Each text flag has a -file twin that reads a file or - (stdin), so quotes and backticks need no escaping.'
]
const TEXT_FLAGS = ['pr', 'text', 'text-file']

export const BOT_PR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'pr', 'status'],
    hidden: true,
    summary: "Read a pull request's reviews whole before calling it ready",
    usage: 'orca bot pr status <owner/repo#n> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'pr'],
    positionalArgs: ['pr'],
    notes: [
      "Lists each person's latest review, everything people posted after an approval, and every unresolved review thread. A later COMMENTED review does not revoke an approval, so both are shown.",
      'reviewDecision and approvals at the head alone can read green while a later comment is open: use this instead of filtering reviews yourself. Checks are separate (`gh pr checks`).'
    ]
  },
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
  }
]
