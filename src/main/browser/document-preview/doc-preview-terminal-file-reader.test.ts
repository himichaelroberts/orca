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

describe('readDocPreviewFile for an outside-workspace document', () => {
  it('reports a sibling the host does not have as missing, not as an outdated host', async () => {
    callRuntimeEnvironment.mockImplementation(async (_root, _env, method, params) => {
      if (method !== 'files.resolveTerminalPath') {
        throw new Error(`unexpected ${method}`)
      }
      // The host's answer for a path that does not exist outside the workspace.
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

    const outcome = await readDocPreviewFile(grant, 'index.html')

    expect(outcome).toEqual({
      ok: false,
      status: 404,
      reason: 'unreadable',
      message: 'Not found'
    })
  })
})
