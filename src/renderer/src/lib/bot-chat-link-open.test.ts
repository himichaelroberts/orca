import { describe, expect, it } from 'vitest'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { botChatOpenFailure } from './bot-chat-link-open'

function refusal(code: string): RuntimeRpcCallError {
  return new RuntimeRpcCallError({
    id: 'request',
    ok: false,
    error: { code, message: 'refused' },
    _meta: { runtimeId: 'runtime' }
  })
}

describe('chat link open failures', () => {
  it('tells a chat the host has no record of from a host that never answered', () => {
    expect(botChatOpenFailure(refusal('invalid_argument'))).toBe('missing')
    expect(botChatOpenFailure(refusal('runtime_unavailable'))).toBe('unreachable')
    expect(botChatOpenFailure(new Error('socket closed'))).toBe('unreachable')
  })
})
