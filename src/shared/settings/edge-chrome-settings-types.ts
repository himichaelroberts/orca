/** The window-edge chrome: the app rail and the sidebars, docked or auto-hidden, and what the left sidebar lists. */
export type EdgeChromeSettings = {
  /** App rail slides off-screen and peeks back on left-edge hover or keyboard focus, like the macOS Dock's auto-hide. */
  appRailAutoHide?: boolean
  /** With Bots shown, the sidebar leaves out the Projects section; the rail's Workspaces item still lists every project. */
  sidebarProjectsHidden?: boolean
  /** With the rail on, the workspace list floats in over the content from the left edge instead of taking a column. */
  leftSidebarAutoHide?: boolean
  /** The right sidebar's panel floats in over the content from the right edge; its side activity bar stays docked. */
  rightSidebarAutoHide?: boolean
}
