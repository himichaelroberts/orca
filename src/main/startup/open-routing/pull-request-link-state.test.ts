import { describe, expect, it } from 'vitest'
import { isRoutedOrcaDeepLink } from './orca-deep-link-url'
import { pullRequestLinkFromArguments } from './pull-request-link-state'

describe('orca://pull from the OS', () => {
  it('is claimed from open-url and held canonically; github.com URLs are not', () => {
    expect(isRoutedOrcaDeepLink('orca://pull/stablyai/orca/42/')).toBe(true)
    expect(isRoutedOrcaDeepLink('orca://pull/stablyai/orca')).toBe(false)
    expect(isRoutedOrcaDeepLink('https://github.com/stablyai/orca/pull/42')).toBe(false)
    expect(pullRequestLinkFromArguments(['--flag', ' orca://pull/stablyai/orca/42/ '])).toBe(
      'orca://pull/stablyai/orca/42'
    )
  })
})
