import { defineFixture } from '../../../component-fixtures/component-fixture'
import { BotItemWorkspaceBody, type BotItemWorkspaceView } from './BotItemWorkspaceSection'

// About as wide as an expanded item's panel at the sidebar's default width.
function Section({
  view,
  shown = false
}: {
  view: BotItemWorkspaceView
  shown?: boolean
}): React.JSX.Element {
  return (
    <div className="flex w-full flex-col bg-sidebar p-2">
      <BotItemWorkspaceBody view={view} shown={shown} tabbable onOpen={() => {}} />
    </div>
  )
}

const live = (
  state: 'running' | 'needs-you',
  host: string | null = null
): BotItemWorkspaceView => ({
  kind: 'live',
  branch: 'harbor/fix-token-refresh',
  host,
  state
})

export const running = defineFixture({
  width: 280,
  render: () => <Section view={live('running')} shown />
})

export const needsYou = defineFixture({
  width: 280,
  render: () => <Section view={live('needs-you')} />
})

export const pairedHost = defineFixture({
  width: 280,
  render: () => <Section view={live('running', 'Build box')} />
})

export const removed = defineFixture({
  width: 280,
  render: () => (
    <Section
      view={{
        kind: 'removed',
        branch: 'harbor/rate-limit-docs',
        pr: { number: 801, url: 'https://github.com/acme/api/pull/801' }
      }}
    />
  )
})

export const noWorker = defineFixture({
  width: 280,
  render: () => <Section view={{ kind: 'none', project: 'acme-api' }} />
})
