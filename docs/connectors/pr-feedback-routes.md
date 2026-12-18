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
- **Catch-up.** At start, each route reads reviews, inline comments and issue comments created
  since its last read (`pr_feedback_routes.read_until`), through the same admission. A new route's
  first read only marks where it starts.
