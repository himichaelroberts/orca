// `bots.pr.post`: the calling bot's comment, reply or review on a pull request, with its intent
// recorded before the GitHub write and its receipt after.
import { BotsPrPost } from '../../../../shared/rpc-contract/bots-pr-params'
import { parseGitHubPrRefOrLink } from '../../../../shared/bots/bot-items'
import { ghExecFileAsync } from '../../../git/command-runner/hosted-cli/gh-exec-file'
import { prFeedbackGitHub } from '../../../bots/pr-feedback/pr-feedback-github'
import { ghJsonRead, ownerLoginOf } from '../../../bots/pr-feedback/pr-feedback-install'
import { postPrFeedback, reconcileIntent } from '../../../bots/pr-feedback/pr-feedback-post'
import { defineMethod } from '../core'
import { writerOf } from './bots-items-write-support'

const ghJsonWrite = async (args: string[]): Promise<unknown> => {
  const { stdout } = await ghExecFileAsync(args, { idempotent: false })
  const value: unknown = JSON.parse(stdout)
  return value
}
const ownerLogin = ownerLoginOf(ghJsonRead)

const POST = defineMethod({
  name: 'bots.pr.post',
  permission: 'workspace',
  share: 'not-shared',
  params: BotsPrPost,
  handler: async (params, context) => {
    const writer = writerOf(params, context)
    const subject = parseGitHubPrRefOrLink(params.pr)
    if (!subject) {
      throw new Error('Name the pull request as owner/repo#123 or its link.')
    }
    const store = context.runtime.botItems.store()
    const github = prFeedbackGitHub(ghJsonRead)
    return await postPrFeedback(
      {
        intents: store,
        write: ghJsonWrite,
        now: Date.now,
        reconcile: (intentId) =>
          void reconcileIntent(
            { intents: store, github, ownerLogin, now: Date.now },
            intentId,
            false
          ).catch(() => undefined)
      },
      {
        botId: writer.bot.id,
        chatId: context.runtime.botItems.chatRootOf(writer.sessionId),
        subject,
        kind: params.kind,
        body: params.text,
        ...(params.to ? { inReplyTo: params.to } : {}),
        ...(params.event ? { event: params.event } : {})
      }
    )
  }
})

export const BOTS_PR_METHODS = [POST]
