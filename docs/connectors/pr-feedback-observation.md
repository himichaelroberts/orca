# PR feedback delivery: Stage 0 observation

Fork-only. Orca logs every GitHub trigger delivery and every `pr_event` delivery it receives to
`<userData>/logs/pr-event-observations.ndjson`: at most 2 MiB plus one rotated file, private to the
machine. Each line carries the delivery's key, rule event, subject, actor id, `fromOwner`,
`reviewState`, head SHA (when the cloud sends one), `occurredAt` and outcome. Comment text is
reduced to its length and a 12-character SHA-256 prefix. Nothing that a delivery does changes.

Outcomes:

| Outcome         | Meaning                                                                                                                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run`           | A rule here took it and it reached a run; `run` says which. `startedBy` equal to the key: it started that run. Another key: it folded into it, or was a duplicate of a key already there. A `skipped_*` status: a missed or refused row |
| `no_run`        | A rule took it, but no run came of it: a wait whose run was already claimed, or a start gate held it                                                                                                                                    |
| `not_taken`     | No rule here takes it: the rule is gone, or `from`/owner filtering refused it                                                                                                                                                           |
| `dropped_inert` | A `pr_event`, which this build accepts and drops                                                                                                                                                                                        |

## What to fill in

Arm a standing (not `--once`) rule on `github.review`, `github.review_comment` and
`github.comment` with `subject=<owner/repo#n>` on a pull request you control, then produce each
event. Record the line or "not delivered" for each row.

| Event                                | Delivered as | Key shape | `fromOwner` | Head SHA present |
| ------------------------------------ | ------------ | --------- | ----------- | ---------------- |
| Human COMMENTED review, empty body   |              |           |             |                  |
| Human inline review comment          |              |           |             |                  |
| Issue-style comment                  |              |           |             |                  |
| Owner-account comment                |              |           |             |                  |
| Bot inline finding                   |              |           |             |                  |
| Bot COMMENTED review with a decision |              |           |             |                  |
| Bot completion-only review           |              |           |             |                  |
