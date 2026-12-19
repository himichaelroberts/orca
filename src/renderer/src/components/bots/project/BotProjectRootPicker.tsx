import { ChevronDown, Folder, FolderGit2, GitBranch, House } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { BotProjectRoot } from '../../../../../shared/bots/bot-project-roots'

function RootIcon({ root, className }: { root: BotProjectRoot | null; className: string }) {
  if (root?.kind === 'home') {
    return <House className={className} aria-hidden />
  }
  if (!root || root.kind === 'worker') {
    return <GitBranch className={className} aria-hidden />
  }
  return root.hasGit ? (
    <FolderGit2 className={className} aria-hidden />
  ) : (
    <Folder className={className} aria-hidden />
  )
}

function rootDetail(
  root: BotProjectRoot,
  repoNames: ReadonlyMap<string, string>,
  t: Translate
): string {
  if (root.kind === 'home') {
    return t('bots.project.root.home', 'Home')
  }
  if (root.kind === 'worker') {
    return (root.repoId && repoNames.get(root.repoId)) || ''
  }
  if (root.link === 'bound') {
    return t('bots.project.root.bound', 'Bound project')
  }
  return root.hasGit
    ? t('bots.project.root.linked', 'Linked project')
    : t('bots.project.root.linkedFolder', 'Linked folder, no Git')
}

/** The Project tab's header: which root its sub-tabs show, chosen from Home, projects and workers. */
export function BotProjectRootPicker({
  roots,
  selected,
  selectedLabel,
  onSelect
}: {
  roots: readonly BotProjectRoot[]
  selected: BotProjectRoot | null
  /** Shown when the chosen root is gone, so the header still names what was picked. */
  selectedLabel: string
  onSelect: (root: BotProjectRoot) => void
}): React.JSX.Element {
  const t = useTranslate()
  const repoNames = new Map<string, string>()
  for (const root of roots) {
    if (root.kind === 'project' && root.repoId) {
      repoNames.set(root.repoId, root.name)
    }
  }
  const groups: { label: string; kind: BotProjectRoot['kind'] }[] = [
    { label: t('bots.project.group.home', 'Home'), kind: 'home' },
    { label: t('bots.project.group.projects', 'Projects'), kind: 'project' },
    { label: t('bots.project.group.workers', 'Worker worktrees'), kind: 'worker' }
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-border bg-background px-2 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={t('bots.project.picker.label', 'Show project root: {{name}}', {
            name: selectedLabel
          })}
        >
          <RootIcon root={selected} className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium">{selectedLabel}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
        <DropdownMenuRadioGroup
          value={selected?.key ?? ''}
          onValueChange={(key) => {
            const root = roots.find((entry) => entry.key === key)
            if (root) {
              onSelect(root)
            }
          }}
        >
          {groups.map(({ label, kind }) => {
            const rows = roots.filter((root) => root.kind === kind)
            if (rows.length === 0) {
              return null
            }
            return (
              <div key={kind} role="group" aria-label={label}>
                <DropdownMenuLabel>{label}</DropdownMenuLabel>
                {rows.map((root) => {
                  const detail = rootDetail(root, repoNames, t)
                  return (
                    <DropdownMenuRadioItem key={root.key} value={root.key} indicator="check">
                      <span className="flex min-w-0 items-start gap-2">
                        <RootIcon root={root} className="mt-0.5 size-3.5 shrink-0" />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{root.name}</span>
                          {detail ? (
                            <span className="truncate text-[11px] text-muted-foreground">
                              {detail}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </DropdownMenuRadioItem>
                  )
                })}
              </div>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
