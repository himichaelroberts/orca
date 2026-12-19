import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { BotProjectRoot } from '../../../../../shared/bots/bot-project-roots'
import { RemovedRow, RootRow, SectionHeading } from './BotSidebarProjectSections'

const root = (
  kind: BotProjectRoot['kind'],
  name: string,
  extra: Partial<BotProjectRoot> = {}
): BotProjectRoot => ({
  key: `${kind}:${name}`,
  kind,
  worktreeId: `${name}-id`,
  executionHostId: 'local',
  repoId: name,
  name,
  link: null,
  hasGit: true,
  ...extra
})

function Sections({ hovered }: { hovered: boolean }): React.JSX.Element {
  const open = (): void => {}
  return (
    <div className="flex w-full flex-col bg-sidebar p-2" data-hovered={hovered || undefined}>
      <SectionHeading label="Projects" />
      <RootRow root={root('project', 'acme-api', { link: 'bound' })} shown={false} onOpen={open} />
      <RootRow root={root('project', 'acme-web', { link: 'linked' })} shown={false} onOpen={open} />
      <RootRow
        root={root('project', 'handbook', { link: 'linked', hasGit: false })}
        shown={false}
        onOpen={open}
      />
      <RootRow
        root={root('project', 'far-repo', { worktreeId: null })}
        shown={false}
        onOpen={open}
      />
      <SectionHeading label="Worktrees" count="2 live" />
      <RootRow root={root('worker', 'harbor/fix-token-refresh')} shown onOpen={open} />
      <RootRow root={root('worker', 'harbor/bump-router')} shown={false} onOpen={open} />
      <RemovedRow
        row={{
          key: 'removed:x',
          worktreeId: 'x',
          itemNumber: 204,
          pr: {
            number: 801,
            url: 'https://github.com/acme/api/pull/801',
            state: 'open',
            title: 'Rate limit docs'
          }
        }}
      />
    </div>
  )
}

export const sections = defineFixture({ width: 280, render: () => <Sections hovered={false} /> })

export const hoverRow = defineFixture({
  width: 280,
  render: () => <Sections hovered />,
  interact: (frame) => {
    const row = frame.querySelectorAll<HTMLElement>('[class*="group/root"]')[4]
    row?.classList.add('fixture-hover')
    row?.querySelector<HTMLElement>('button')?.focus()
  }
})
