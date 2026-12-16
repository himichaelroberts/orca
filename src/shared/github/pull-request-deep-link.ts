/** `orca://pull/<owner>/<repo>/<number>[/files|/checks]`: open a github.com pull request in Orca's PR page. */
export type PullRequestDeepLink = {
  owner: string
  repo: string
  number: number
  tab: PullRequestDeepLinkTab
}

export type PullRequestDeepLinkTab = 'conversation' | 'files' | 'checks'

const SLUG_SEGMENT = /^[\w.-]{1,100}$/
const NUMBER = /^[1-9]\d{0,9}$/

function fromSegments(
  segments: readonly string[],
  tabFor: (tail: string | undefined) => PullRequestDeepLinkTab | null
): PullRequestDeepLink | null {
  const [owner, repo, number, tail, ...rest] = segments
  const tab = tabFor(tail)
  if (
    !owner ||
    !repo ||
    !number ||
    rest.length > 0 ||
    !tab ||
    !SLUG_SEGMENT.test(owner) ||
    !SLUG_SEGMENT.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !NUMBER.test(number)
  ) {
    return null
  }
  return { owner, repo, number: Number(number), tab }
}

function deepLinkTab(tail: string | undefined): PullRequestDeepLinkTab | null {
  return tail === undefined ? 'conversation' : tail === 'files' || tail === 'checks' ? tail : null
}

export function parsePullRequestDeepLink(value: string): PullRequestDeepLink | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'orca:' || url.hostname !== 'pull' || url.port || url.username) {
    return null
  }
  return fromSegments(url.pathname.split('/').slice(1).filter(Boolean), deepLinkTab)
}

export function formatPullRequestDeepLink(link: PullRequestDeepLink): string {
  const base = `orca://pull/${link.owner}/${link.repo}/${link.number}`
  return link.tab === 'conversation' ? base : `${base}/${link.tab}`
}

/** The pull request's page on github.com, where the link's tab is a page of its own. */
export function pullRequestDeepLinkGitHubUrl(link: PullRequestDeepLink): string {
  const base = `https://github.com/${link.owner}/${link.repo}/pull/${link.number}`
  return link.tab === 'conversation' ? base : `${base}/${link.tab}`
}

/** A github.com pull request URL as a deep link; null for any other URL, including GitHub Enterprise. */
export function pullRequestDeepLinkFromGitHubUrl(href: string): PullRequestDeepLink | null {
  let url: URL
  try {
    url = new URL(href.trim())
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    (host !== 'github.com' && host !== 'www.github.com') ||
    url.port
  ) {
    return null
  }
  const [owner, repo, kind, number, tail] = url.pathname.split('/').filter(Boolean)
  if (kind !== 'pull') {
    return null
  }
  // GitHub's own sub-pages: anything past the number opens the conversation unless it names a tab.
  return fromSegments([owner ?? '', repo ?? '', number ?? ''], () =>
    tail === 'files' || tail === 'changes' ? 'files' : tail === 'checks' ? 'checks' : 'conversation'
  )
}
