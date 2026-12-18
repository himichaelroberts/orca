# PR feedback routes

An agent that owns a pull request through an open item hears new review feedback on it without
arming a wait.

- **Route.** Each (bot, PR) linked by an open, unassigned item gets one standing automation:
  `github.review`, `github.review_comment` and `github.comment` with `subject=<owner/repo#n>`.
  It runs in the chat of the most recently active linking item. Its `creationKey` is
  `pr-route:<bot>:<chat>:<pr>`, so creating it is idempotent. Reconcile runs at start and after
  every bot item write. A chat move is a delete plus a create; closing the last linking item removes
  the route.
- **Budget.** A hello lists at most 100 rules. Routes take whatever is left after every other bot
  rule, minus 10. Over budget, the least recently active PRs are not routed, and their item gets an
  Orca comment that says so.
- **Admission.** Every route delivery is checked against the ledger
  (`pr_feedback_objects` in `bot-items.sqlite`), keyed by bot, PR, object kind and GitHub object id.
  A resend, a catch-up duplicate or a chat move never wakes the bot twice. A new object id always
  does, even on a review or thread whose earlier wake finished.
- **Batching.** With no run to fold into, the first object waits 4 s, so a review and its inline
  comments start one run. An object folds only into a run whose prompt hasn't reached its chat yet;
  once a turn has its prompt, new feedback starts one more run, queued behind that turn.
- **Head facts.** One REST read of the object and the PR gives `eventCommit`, `headNow` and
  `stale`. A comment on an older head is still admitted; the wake says it is stale.
- **Catch-up.** At start, and once more after each delivery to it (one read at a time per route,
  so feedback the cloud never sent, such as a bot finding, is found while something woke it), each
  route reads reviews, inline comments and issue comments created
  since its last read (`pr_feedback_routes.read_until`), through the same admission. A new route's
  first read only marks where it starts.
- **Attribution.** The agent posts as its owner, so login can't tell them apart.
  `orca bot pr comment|reply` (`bots.pr.post`) commits an intent (`pr_feedback_intents`:
  bot, chat, PR, kind, `in_reply_to`, body SHA-256) before the `gh api` write, and a receipt
  (comment id and review id) after it. A failed or unanswered write stays pending; it is never
  marked failed, because GitHub may have taken it. Agents never review: `bots.pr.post` refuses a
  review, with any event, before anything is recorded, so approving and requesting changes stay with
  people. An owner-account event is:
  - the agent's (`self`) when a receipt names its id, or its review id for a reply's envelope;
  - **held** when a pending intent of the same kind and words was made in the last 10 minutes.
    It is settled off the delivery: the receipt arriving makes it `self`; otherwise, after
    2 minutes, one REST read either finds the post or abandons the intent;
  - otherwise the owner's own words, which **wake the agent**.

  At start, pending intents older than 2 minutes are settled from GitHub, and held objects are
  screened again.

- **Self-loop pause.** An owner-account wake that follows the last one within 15 minutes, with no
  attributed post in between, counts as a possible self-loop. The second in a row pauses
  owner-account wakes on that PR for 6 hours and says so on its item. Anyone else's comments still
  wake the agent, and its next attributed post resumes owner wakes. Posts made with raw `gh` are
  not seen; this pause is their backstop.

- **Review bots.** An object from a bot (GitHub `Bot` type, a `[bot]` login, a
  `prBotAuthorOverrides` login, or a profiled login) skips attribution and is classified by
  content. Review state can't decide it, because review bots post findings and verdicts as
  `COMMENTED`. In order:
  1. The same inline finding (path, posted line, and body with links, commit ids and HTML
     comments removed) posted again by the same bot on the same commit → `noise`.
  2. A body containing one of the profile's `wake` phrases → wake.
  3. An empty review (a reply's envelope), or a bot `APPROVED` review → `noise`.
  4. A body containing one of the profile's `quiet` phrases → `noise` (completion or
     acknowledgement).
  5. An inline comment, including a bot reply in a thread the agent started → wake.
  6. Any other post from a profiled bot → wake. An unprofiled bot's review body or PR comment →
     `noise`; its findings arrive inline.

  An inline finding the same bot posted before on an older commit wakes with
  `finding: persists` ("the fix did not hold"). It wakes with `finding: reintroduced` when the bot
  made a full review run (a review matching `runs`) on a commit in between without posting it.
  Line drift makes it a new finding, which still wakes.

  `cursor[bot]` is built in. Bugbot run summaries (`<!-- BUGBOT_REVIEW -->`) are quiet and count
  as runs. Everything else from that login wakes: inline findings, and any Cursor automation's
  COMMENTED verdict, such as an approver asking for a person. Other bots, or extra phrases, go in
  settings as `prBotProfiles`. Each entry replaces the built-in one for its login. No settings
  screen or CLI sets it yet; until one does, the built-in profile is what applies:

  ```json
  "prBotProfiles": [
    { "login": "cursor[bot]", "quiet": ["<!-- BUGBOT_REVIEW -->", "decision: approved"],
      "runs": ["<!-- BUGBOT_REVIEW -->"] },
    { "login": "example-reviewer[bot]", "wake": ["needs changes"], "quiet": ["no issues found"] }
  ]
  ```

  Phrases are case-insensitive substrings, not patterns: at most 50 per list, 200 characters
  each.

- **Reading it whole.** `orca bot pr status <owner/repo#n>` (`bots.pr.status`) answers whether
  reviews leave anything open. It makes three REST reads (head, reviews, inline and PR comments)
  and one GraphQL read (`reviewDecision`, `mergeStateStatus`, the first 100 review threads), and
  lists:
  - each person's latest review beside their last approval. A later COMMENTED review, even an
    empty one, does not revoke an approval, and it is shown next to it;
  - everything people posted after the earliest standing approval: reviews with a body, inline
    comments and PR comments. Bot posts are left out by the same rules as above;
  - every unresolved thread, with who started it and who spoke last.

  When any of that is open, the last line says it isn't ready on reviews, whatever
  `reviewDecision` says. Checks stay with `gh pr checks`. The route prompt, the default
  `watch-pr` prompt and the bot preamble's PR wait prompt all tell the agent to read it this way.
