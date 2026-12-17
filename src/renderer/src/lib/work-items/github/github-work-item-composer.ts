import type { AppState } from '@/store/types'
import type { LinkedWorkItemSummary } from '@/lib/workspace/creation/new-workspace'
import { getWorkItemRepo } from '@/lib/work-items/work-item-repo-row'
import { getGitHubWorkItemWorkspaceSeed } from '@/components/task-page/task-page-source-context'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'
import { getTaskPageRepoSourceContext } from '../task-repo-source-context'

/** The new-workspace composer, seeded from a GitHub issue or PR. */
export function openGitHubWorkItemComposer(
  state: Pick<AppState, 'repos' | 'openModal'>,
  item: GitHubWorkItem
): void {
  const linkedWorkItem: LinkedWorkItemSummary = {
    provider: 'github',
    type: item.type,
    number: item.number,
    title: item.title,
    url: item.url,
    ...(item.repoId ? { repoId: item.repoId } : {})
  }
  state.openModal('new-workspace-composer', {
    linkedWorkItem,
    initialGitHubWorkItem: item,
    taskSourceContext: getTaskPageRepoSourceContext(getWorkItemRepo(state.repos, item), 'github'),
    prefilledName: getGitHubWorkItemWorkspaceSeed(item),
    initialRepoId: item.repoId,
    enableIssueAutomation: item.type === 'issue',
    telemetrySource: 'sidebar'
  })
}
