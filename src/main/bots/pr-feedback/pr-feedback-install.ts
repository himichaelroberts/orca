// Wires PR routes into a host: their automations follow its bot items, and every trigger delivery
// for one passes admission before it runs.
import type { Automation } from '../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import { isFinalAutomationRunStatus } from '../../../shared/automations/history/automation-run'
import type { AutomationRunEvent } from '../../../shared/automation-event-triggers'
import type { Bot } from '../../../shared/bot-types'
import { ghExecFileAsync } from '../../git/command-runner/hosted-cli/gh-exec-file'
import type { RuntimeAutomationCreateInput } from '../../runtime/integrations/automations/runtime-automation-run-context'
import type { BotItemsRemote } from '../bot-items-ops'
import { PrFeedbackAdmission, type PrFeedbackLedger } from './pr-feedback-admission'
import { botScreen, type PrBotScreenDeps } from './pr-feedback-bot-screen'
import type { PrFeedbackScreen } from './pr-feedback-screen'
import { attributionScreen, reconcilePendingIntents } from './pr-feedback-attribution'
import { prRouteOf } from './pr-feedback-routes'
import { prFeedbackGitHub, type GitHubJsonRead } from './pr-feedback-github'
import { PrRouteSync } from './pr-feedback-route-sync'

export type PrFeedbackRuntime = {
  botItems: { existingStore: (startUsageLimitWaits?: boolean) => Promise<BotItemsRemote | null> }
  bots: { enabled: () => boolean; list: () => readonly Bot[] }
  createAutomation: (input: RuntimeAutomationCreateInput) => Promise<Automation>
  deleteAutomation: (id: string) => Promise<unknown>
  runAutomationForEvent: (id: string, event: AutomationRunEvent) => Promise<AutomationRun | null>
  botItemWrites: { on: (listener: () => void) => () => void }
}

export type PrFeedbackStore = {
  listAutomations: () => Automation[]
  listAutomationRuns: (automationId: string) => readonly AutomationRun[]
  getSettings: PrBotScreenDeps['settings']
}

/** `gh api`, paginated reads slurped into one array of pages. */
export const ghJsonRead: GitHubJsonRead = async (path, options) => {
  const args = [
    'api',
    path,
    ...(options?.paginate ? ['--paginate', '--slurp'] : []),
    ...(options?.args ?? [])
  ]
  const { stdout } = await ghExecFileAsync(args, { idempotent: true })
  const value: unknown = JSON.parse(stdout)
  return value
}

/** The owner's GitHub login as `gh` signs in, read once; a failed read is tried again next time. */
export function ownerLoginOf(read: GitHubJsonRead): () => Promise<string | null> {
  let login: Promise<string | null> | null = null
  return () =>
    (login ??= read('user').then(
      (user) => {
        const value = user && typeof user === 'object' ? Reflect.get(user, 'login') : null
        return typeof value === 'string' ? value : null
      },
      () => {
        login = null
        return null
      }
    ))
}

export function installPrFeedback(
  runtime: PrFeedbackRuntime,
  store: PrFeedbackStore,
  options: { read?: GitHubJsonRead; screen?: PrFeedbackScreen } = {}
) {
  const read = options.read ?? ghJsonRead
  const warn = (message: string, error?: unknown) => console.warn(message, error)
  const ledger = (): Promise<PrFeedbackLedger | null> => runtime.botItems.existingStore(false)
  const owner = ownerLoginOf(read)
  const github = prFeedbackGitHub(read)
  const items = () => runtime.botItems.existingStore(false)
  const commentOnItem = async (botId: string, subject: string, text: string, why: string) => {
    const store = await items()
    const row = (await store?.prFeedbackRouteLinks())?.find(
      (link) => link.botId === botId && link.subject.toLowerCase() === subject.toLowerCase()
    )
    if (store && row) {
      await store.orcaComment(row.itemUid, text, why)
    }
  }
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref?.())
  const screen =
    options.screen ??
    botScreen(
      { store: items, settings: () => store.getSettings() },
      attributionScreen({
        store: items,
        github,
        ownerLogin: owner,
        paused: (botId, subject, until) =>
          commentOnItem(
            botId,
            subject,
            `Comments from your GitHub account on ${subject} no longer wake me until ${new Date(until).toISOString()}: twice in a row one answered my last wake and Orca couldn't tell it from my own post. Comments from anyone else still wake me; my next post through \`orca bot pr\` resumes them.`,
            'pr_feedback_paused'
          ),
        now: Date.now,
        wait
      })
    )
  const admission = new PrFeedbackAdmission({
    ledger,
    github,
    automations: () => store.listAutomations(),
    run: (id, event) => runtime.runAutomationForEvent(id, event),
    hasFoldableRun: (id, subject) =>
      store
        .listAutomationRuns(id)
        .some(
          (run) =>
            run.trigger === 'event' &&
            run.event?.subject === subject &&
            run.status !== 'dispatched' &&
            !isFinalAutomationRunStatus(run.status)
        ),
    screen,
    now: Date.now,
    wait,
    warn
  })
  const sync = new PrRouteSync({
    links: async () =>
      (await runtime.botItems.existingStore(false))?.prFeedbackRouteLinks() ?? null,
    automations: () => store.listAutomations(),
    routable: (botId) =>
      runtime.bots.enabled() && runtime.bots.list().some((bot) => bot.id === botId && bot.github),
    create: (input) => runtime.createAutomation(input),
    remove: (id) => runtime.deleteAutomation(id),
    forget: async (botId, subject) =>
      (await runtime.botItems.existingStore(false))?.prFeedbackForgetRoute(botId, subject),
    catchUp: (automation) => admission.catchUp(automation),
    unwatched: async (itemUid, subject) =>
      (await runtime.botItems.existingStore(false))?.orcaComment(
        itemUid,
        `Orca isn't listening for review feedback on ${subject}: this computer already follows as many pull requests as Orca Cloud takes. Close finished items to free room.`,
        'pr_feedback_unwatched'
      ),
    warn
  })
  const stopListening = runtime.botItemWrites.on(() => sync.schedule())
  return {
    deliver: (automationId: string, event: AutomationRunEvent) =>
      admission.deliver(automationId, event),
    start: async () => {
      try {
        await reconcilePendingIntents({ store: items, github, ownerLogin: owner, now: Date.now })
        await sync.start()
        const held = (await (await items())?.prFeedbackHeld()) ?? []
        for (const object of held) {
          const automation = store.listAutomations().find((entry) => {
            const route = prRouteOf(entry)
            return (
              route?.botId === object.botId &&
              route.subject.toLowerCase() === object.subject.toLowerCase()
            )
          })
          if (automation) {
            await admission.resumeHeld(automation, object)
          }
        }
      } catch (error) {
        warn('[pr-feedback] could not start', error)
      }
    },
    stop: stopListening
  }
}
