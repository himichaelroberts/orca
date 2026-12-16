import { isPluginInstallLinkArgument } from '../../../shared/plugins/catalog/plugin-install-link'
import { parseSkillShareId } from '../../../shared/skills/sharing/skill-share-link'
import { parsePullRequestDeepLink } from '../../../shared/github/pull-request-deep-link'

/** macOS open-url: claim only links Orca routes, so other schemes keep their default handling. */
export function isRoutedOrcaDeepLink(url: string): boolean {
  return (
    parseSkillShareId(url) !== null ||
    isPluginInstallLinkArgument(url) ||
    parsePullRequestDeepLink(url) !== null
  )
}
