export type BrowserLinkOpeningSettings = {
  /** Links from Orca surfaces join the browser without taking focus from the pane they came from. */
  openLinksInAppInBackground?: boolean
  /** Hand Notion and Linear web links to their installed desktop apps; optional so older profiles default on. */
  openLinksInDesktopApps?: boolean
  /** Per-app switches under openLinksInDesktopApps. */
  openNotionLinksInDesktopApp?: boolean
  openLinearLinksInDesktopApp?: boolean
}

export const DEFAULT_BROWSER_LINK_OPENING_SETTINGS = {
  openLinksInAppInBackground: false,
  openLinksInDesktopApps: true,
  openNotionLinksInDesktopApp: true,
  openLinearLinksInDesktopApp: true
} as const satisfies BrowserLinkOpeningSettings
