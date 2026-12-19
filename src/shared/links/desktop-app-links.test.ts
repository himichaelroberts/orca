import { describe, expect, it } from 'vitest'
import { resolveDesktopAppLink } from './desktop-app-links'

describe('resolveDesktopAppLink', () => {
  it.each([
    ['https://www.notion.so/acme/Roadmap-0123abcd', 'notion://www.notion.so/acme/Roadmap-0123abcd'],
    ['https://notion.so/acme/Roadmap-0123abcd', 'notion://www.notion.so/acme/Roadmap-0123abcd'],
    [
      'https://www.notion.so/acme/Roadmap-0123abcd?pvs=4#block-1',
      'notion://www.notion.so/acme/Roadmap-0123abcd?pvs=4#block-1'
    ],
    ['https://WWW.Notion.SO/acme', 'notion://www.notion.so/acme'],
    ['https://linear.app/acme/issue/ACM-123/fix-the-login-loop', 'linear://acme/issue/ACM-123'],
    ['https://linear.app/acme/issue/ACM-123', 'linear://acme/issue/ACM-123'],
    [
      'https://linear.app/acme/issue/ACM-123/fix-it#comment-9f2c',
      'linear://acme/issue/ACM-123#comment-9f2c'
    ],
    [
      'https://linear.app/acme/document/launch-plan-5b1e7c2d9a0f',
      'linear://acme/document/launch-plan-5b1e7c2d9a0f'
    ],
    [
      'https://linear.app/acme/project/q3-launch-1a2b3c/overview',
      'linear://acme/project/q3-launch-1a2b3c/overview'
    ],
    ['https://linear.app/acme/view/my-view?layout=board', 'linear://acme/view/my-view?layout=board']
  ])('%s → %s', (input, expected) => {
    expect(resolveDesktopAppLink(input)?.url).toBe(expected)
  })

  it.each([
    'https://acme.notion.site/Public-Page-0123abcd',
    'https://notion.so.evil.example/acme',
    'https://evilnotion.so/acme',
    'https://api.notion.com/v1/oauth/authorize',
    'http://www.notion.so/acme',
    'https://user:pw@www.notion.so/acme',
    'https://www.notion.so:8443/acme',
    'https://linear.app/',
    'https://linear.app/oauth/authorize?client_id=x',
    'https://linear.app/login',
    'https://uploads.linear.app/acme/file.png',
    'https://linear.app.evil.example/acme/issue/ACM-1',
    'notion://www.notion.so/acme',
    'linear://acme/issue/ACM-1',
    'not a url'
  ])('leaves %s on the web', (input) => {
    expect(resolveDesktopAppLink(input)).toBeNull()
  })
})
