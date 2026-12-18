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
import {
  ownerAccountIsSelf,
  PrFeedbackAdmission,
  type PrFeedbackLedger,
  type PrFeedbackScreen
} from './pr-feedback-admission'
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
}

/** `gh api`, paginated reads slurped into one array of pages. */
export const ghJsonRead: GitHubJsonRead = async (path, options) => {
  const args = ['api', path, ...(options?.paginate ? ['--paginate', '--slurp'] : [])]
  const { stdout } = await ghExecFileAsync(args, { idempotent: true })
  const value: unknown = JSON.parse(stdout)
  return value
}

export function installPrFeedback(
  runtime: PrFeedbackRuntime,
  store: PrFeedbackStore,
  options: { read?: GitHubJsonRead; screen?: PrFeedbackScreen } = {}
) {
  const read = options.read ?? ghJsonRead
  const warn = (message: string, error?: unknown) => console.warn(message, error)
  const ledger = (): Promise<PrFeedbackLedger | null> => runtime.botItems.existingStore(false)
  let ownerLogin: Promise<string | null> | null = null
  const owner = () =>
    (ownerLogin ??= read('user').then(
      (user) => {
        const login = user && typeof user === 'object' ? Reflect.get(user, 'login') : null
        return typeof login === 'string' ? login : null
      },
      () => {
        ownerLogin = null
        return null
      }
    ))
  const admission = new PrFeedbackAdmission({
    ledger,
    github: prFeedbackGitHub(read),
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
    screen: options.screen ?? ownerAccountIsSelf(owner),
    now: Date.now,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.()),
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
    start: () =>
      sync.start().catch((error: unknown) => warn('[pr-feedback] could not start', error)),
    stop: stopListening
  }
}
