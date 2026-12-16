# Pull request links

`orca://pull/...` opens a github.com pull request in Orca's pull request page. Write it when you mean
"open this in Orca". A `https://github.com/...` link always opens GitHub; Orca never rewrites it.

```
orca://pull/<owner>/<repo>/<number>          Conversation
orca://pull/<owner>/<repo>/<number>/files    Files changed
orca://pull/<owner>/<repo>/<number>/checks   Checks
```

Example: `orca://pull/stablyai/orca/1234/checks`.

## In chat

Write it as a Markdown link. Plain `orca://` text is not turned into a link.

```markdown
[Open #1234 in Orca](orca://pull/stablyai/orca/1234)
```

Clicking it opens the pull request in the Orca window you clicked in, never another Orca app. Pair
it with the GitHub URL when the reader might not use Orca.

## Outside Orca

On macOS, `open "orca://pull/stablyai/orca/1234"` from a terminal or a link in another app opens it
in the Orca app that macOS has registered for `orca://`. With two Orca builds installed, that is
usually the packaged app, even when a dev build is running.

## Which project opens it

Orca needs a project with a GitHub remote to show the pull request, but reads the PR itself from
the link's owner and repo. It picks, in order:

1. A project whose `origin` or fork parent is `<owner>/<repo>`.
2. A project whose remote has the same repo name under another owner, such as a clone of upstream
   opening its fork's pull request.

A server reads a PR through a project only when the PR's repo is that project's `origin` or
`upstream` remote. For any other match, such as a fork's PR opened through a clone of upstream,
Orca reads the conversation by owner and repo instead, on the same host and then this computer.
Files and Checks are not available for that PR.

Ties go to the chat's own project, then to the chat's host. Hidden projects and projects on a
paired Orca server count. If nothing matches, Orca says so and offers **Open on GitHub**.

Only `github.com` is supported. GitHub Enterprise pull requests keep their web links.
