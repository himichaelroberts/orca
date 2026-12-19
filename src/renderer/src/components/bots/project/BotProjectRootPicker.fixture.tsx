import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { BotProjectRoot } from '../../../../../shared/bots/bot-project-roots'
import { BotProjectRootPicker } from './BotProjectRootPicker'
import { BotProjectUnavailable } from './BotProjectUnavailable'

const root = (
  kind: BotProjectRoot['kind'],
  name: string,
  extra: Partial<BotProjectRoot> = {}
): BotProjectRoot => ({
  key: `${kind}:${name}`,
  kind,
  worktreeId: `${name}-id`,
  executionHostId: 'local',
  repoId: kind === 'home' ? null : name.split('/')[0]!,
  name,
  link: null,
  hasGit: kind !== 'home',
  ...extra
})

const roots = [
  root('home', 'Harbor'),
  root('project', 'acme-api', { repoId: 'acme-api', link: 'bound' }),
  root('project', 'acme-web', { repoId: 'acme-web', link: 'linked' }),
  root('project', 'handbook', { repoId: 'handbook', link: 'linked', hasGit: false }),
  root('worker', 'harbor/fix-token-refresh', { repoId: 'acme-api' }),
  root('worker', 'harbor/bump-router', { repoId: 'acme-web' })
]

function Picker({ index }: { index: number }): React.JSX.Element {
  return (
    <div className="p-2">
      <BotProjectRootPicker
        roots={roots}
        selected={roots[index]!}
        selectedLabel={roots[index]!.name}
        onSelect={() => {}}
      />
    </div>
  )
}

export const worker = defineFixture({ width: 350, render: () => <Picker index={4} /> })

export const open = defineFixture({
  width: 350,
  render: () => <Picker index={4} />,
  interact: (frame) => {
    const trigger = frame.querySelector<HTMLButtonElement>('button')
    trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  }
})

export const unavailable = defineFixture({
  width: 350,
  render: () => (
    <div className="flex h-48 flex-col">
      <BotProjectUnavailable reason="This bot’s computer is offline." />
    </div>
  )
})
