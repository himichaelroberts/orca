export const DESKTOP_LINK_APPS = ['notion', 'linear'] as const
export type DesktopLinkApp = (typeof DESKTOP_LINK_APPS)[number]

/** The only custom schemes Orca will hand to the OS for a clicked web link. */
export const DESKTOP_LINK_APP_PROTOCOLS: Record<DesktopLinkApp, `${string}:`> = {
  notion: 'notion:',
  linear: 'linear:'
}

export type DesktopAppLink = { app: DesktopLinkApp; url: string }

const NOTION_HOSTS = new Set(['www.notion.so', 'notion.so'])
// Why: sign-in and consent pages must finish in the browser that started them.
const LINEAR_WEB_ONLY_PREFIXES = ['oauth', 'login', 'signup', 'logout']

/** Rewrites an allowlisted https web link to its desktop app's deep link; null when none applies. */
export function resolveDesktopAppLink(rawUrl: string): DesktopAppLink | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    return null
  }
  const host = url.hostname.toLowerCase()
  const suffix = `${url.search}${url.hash}`
  if (NOTION_HOSTS.has(host)) {
    return { app: 'notion', url: `notion://www.notion.so${url.pathname}${suffix}` }
  }
  if (host === 'linear.app') {
    const segments = url.pathname.split('/').filter(Boolean)
    if (segments.length === 0 || LINEAR_WEB_ONLY_PREFIXES.includes(segments[0].toLowerCase())) {
      return null
    }
    // Issue URLs carry a title slug after the identifier; the app opens by identifier.
    const path = segments[1] === 'issue' && segments.length > 3 ? segments.slice(0, 3) : segments
    return { app: 'linear', url: `linear://${path.join('/')}${suffix}` }
  }
  return null
}
