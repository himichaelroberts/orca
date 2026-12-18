// `bots.pr.post`: the calling bot's comment, reply or review on a pull request, with its intent
// recorded before the GitHub write and its receipt after.
import { BotsPrPost, BotsPrStatus } from '../../../../shared/rpc-contract/bots-pr-params'
import { parseGitHubPrRefOrLink } from '../../../../shared/bots/bot-items'
import { ghExecFileAsync } from '../../../git/command-runner/hosted-cli/gh-exec-file'
import { prFeedbackGitHub, splitSubject } from '../../../bots/pr-feedback/pr-feedback-github'
import { isPrBotObject } from '../../../bots/pr-feedback/pr-feedback-bot-screen'
import {
  parsePrReviewGraph,
  PR_REVIEW_GRAPH_QUERY,
  prReviewPicture,
  prReviewPictureLines
} from '../../../bots/pr-feedback/pr-review-picture'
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

const STATUS = defineMethod({
  name: 'bots.pr.status',
  permission: 'workspace',
  share: 'not-shared',
  params: BotsPrStatus,
  handler: async (params, context) => {
    const subject = parseGitHubPrRefOrLink(params.pr)
    const pr = subject ? splitSubject(subject) : null
    if (!subject || !pr) {
      throw new Error('Name the pull request as owner/repo#123 or its link.')
    }
    const github = prFeedbackGitHub(ghJsonRead)
    const [head, objects, graph] = await Promise.all([
      github.head(subject),
      github.since(subject, 0),
      ghJsonRead('graphql', {
        args: [
          '-f',
          `query=${PR_REVIEW_GRAPH_QUERY}`,
          '-f',
          `owner=${pr.owner}`,
          '-f',
          `name=${pr.repo}`,
          '-F',
          `number=${pr.number}`
        ]
      })
    ])
    const settings = context.runtime.requireStore().getSettings()
    const store = await context.runtime.botItems.existingStore(false)
    const receipts = await Promise.all(
      objects.map(async (object) =>
        (await store?.prIntentReceiptFor(object.objectId)) ? object.objectId : null
      )
    )
    const ownPosts = new Set(receipts.filter((id): id is string => id !== null))
    const { reviewDecision, mergeState, threads, truncated } = parsePrReviewGraph(graph)
    const input = {
      subject,
      head,
      reviewDecision,
      mergeState,
      objects,
      threads,
      threadsTruncated: truncated,
      isBot: (object: Parameters<typeof isPrBotObject>[0]) => isPrBotObject(object, settings),
      ownPosts
    }
    const picture = prReviewPicture(input)
    return { ...picture, lines: prReviewPictureLines(input, picture) }
  }
})

export const BOTS_PR_METHODS = [POST, STATUS]
