import { describe, expect, it, vi } from 'vitest'

const callRuntimeEnvironment = vi.hoisted(() => vi.fn())

vi.mock('../../ipc/runtime-environments/requests/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment
}))
vi.mock('../../ipc/runtime-environments/catalog/runtime-environment-registry-root', () => ({
  getRuntimeEnvironmentRegistryRoot: () => '/registry'
}))
vi.mock('../../../shared/remote-runtime/host-store/runtime-environment-store', () => ({
  resolveEnvironment: async () => ({ createdAt: 1 })
}))

import { authorizeDocPreviewDirectory, mintDocPreviewGrant } from './doc-preview-grant-registry'
import { readDocPreviewFile } from './doc-preview-file-reader'

const ATTACHMENT_DIR = '/Users/me/Library/Application Support/orca/agent-session-attachments/a1'

// Any host's answer for a path outside its workspaces that it has no file for, or (before absolute-file grants) would not grant.
function hostAnswersAbsent(capabilities: string[]): void {
  callRuntimeEnvironment.mockImplementation(async (_root, _env, method, params) => {
    if (method === 'status.get') {
      return { ok: true, result: { capabilities } }
    }
    if (method !== 'files.resolveTerminalPath') {
      throw new Error(`unexpected ${method}`)
    }
    return {
      ok: true,
      result: {
        worktree: 'wt',
        relativePath: null,
        absolutePath: params.pathText,
        exists: false,
        isDirectory: false
      }
    }
  })
}

async function readSiblingOfAttachment(): Promise<unknown> {
  const grant = mintDocPreviewGrant({
    owner: {
      kind: 'runtime',
      environmentId: 'paired',
      worktreeSelector: 'id:wt',
      worktreeRoot: '/Users/me/repo',
      fileAccess: 'terminal-artifact'
    },
    root: ATTACHMENT_DIR,
    entryRelativePath: 'plan.html',
    browserPageId: 'page'
  })
  // The user approved the attachment's folder, so the read reaches the host.
  authorizeDocPreviewDirectory(grant.id, 'index.html')
  return readDocPreviewFile(grant, 'index.html')
}

describe('readDocPreviewFile for a missing file outside the workspace', () => {
  it('reports it as missing when the host grants any file outside its workspaces', async () => {
    hostAnswersAbsent(['files.resolve-terminal-path.absolute-files.v1'])

    expect(await readSiblingOfAttachment()).toEqual({
      ok: false,
      status: 404,
      reason: 'unreadable',
      message: 'Not found'
    })
  })

  it('still asks for an update when an older host may be refusing a file it has', async () => {
    hostAnswersAbsent([])

    expect(await readSiblingOfAttachment()).toEqual({
      ok: false,
      status: 404,
      reason: 'unreadable',
      message: 'Update Orca on the paired machine to preview files outside its workspaces.'
    })
  })
})
