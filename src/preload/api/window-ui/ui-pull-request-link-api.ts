import { ipcRenderer } from 'electron'

/** `orca://pull/...` from the OS, canonical; the renderer opens it in the PR page. */
export type PullRequestLinkUiApi = {
  onOpenPullRequestLink: (callback: (link: string) => void) => () => void
  consumePendingPullRequestLink: () => Promise<string | null>
}

export const pullRequestLinkUiApi = {
  onOpenPullRequestLink: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, link: string): void => callback(link)
    ipcRenderer.on('ui:openPullRequestLink', listener)
    return () => ipcRenderer.removeListener('ui:openPullRequestLink', listener)
  },
  consumePendingPullRequestLink: () => ipcRenderer.invoke('ui:consumePendingPullRequestLink')
} satisfies PullRequestLinkUiApi
