import {
  parsePullRequestDeepLink,
  pullRequestDeepLinkFromGitHubUrl,
  type PullRequestDeepLink
} from './pull-request-deep-link'

/** A chat link to a github.com pull request, written either as its github.com URL or as `orca://pull`. */
export function pullRequestLinkFromHref(href: string | undefined): PullRequestDeepLink | null {
  if (!href) {
    return null
  }
  return parsePullRequestDeepLink(href) ?? pullRequestDeepLinkFromGitHubUrl(href)
}

function withoutTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

/** Whether a link's words only restate the PR (the bare URL, `#12`, `PR #12`, `owner/repo#12`), so a
 *  titled chip may replace them; words the author chose stay as written. */
export function isPullRequestChipLabel(
  text: string,
  href: string,
  link: Pick<PullRequestDeepLink, 'owner' | 'repo' | 'number'>
): boolean {
  const label = text.trim()
  if (!label) {
    return false
  }
  if (withoutTrailingSlash(label) === withoutTrailingSlash(href)) {
    return true
  }
  const number = /^(?:PR\s*)?#(\d+)$/i.exec(label)?.[1]
  if (number) {
    return Number(number) === link.number
  }
  const qualified = /^([\w.-]+)\/([\w.-]+)#(\d+)$/.exec(label)
  return (
    !!qualified &&
    qualified[1].toLowerCase() === link.owner.toLowerCase() &&
    qualified[2].toLowerCase() === link.repo.toLowerCase() &&
    Number(qualified[3]) === link.number
  )
}

/** The chip's words after `PR #<n>`: the PR's title once known, else its repo. */
export function pullRequestChipDetail(
  link: Pick<PullRequestDeepLink, 'owner' | 'repo'>,
  title: string | null | undefined
): string {
  return title?.trim() || `${link.owner}/${link.repo}`
}
