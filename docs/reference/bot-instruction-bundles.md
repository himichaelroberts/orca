# Linked instruction bundles

A bundle is a folder of always-on instructions and skills that several bots share by reference. Edit it once and every bot it is linked to gets the change, including chats that are already running.

## What a bundle is

A bundle is any Orca project that you can link to a bot under Settings › Bots › _bot_ › Skills › Link a project. It can be a git repo or a plain folder. Orca reads two things from it:

```
my-conventions/
└── .agents/
    ├── INSTRUCTIONS.md      # always on: placed in every chat of every bot it is linked to
    └── skills/
        └── item-markers/
            └── SKILL.md     # on demand: loaded when the agent judges it relevant
```

- `.agents/INSTRUCTIONS.md` is optional. It must be a real file (a symlink is refused) and at most 64 KB. If it is empty, it is skipped.
- `.agents/skills/` works as it always has. If it is missing, Orca reads `.claude/skills/` instead.
- Nothing else in the project is read: not its settings, plugins, commands, `AGENTS.md` or `CLAUDE.md`.
- Only projects on the computer the bot lives on are loaded. Remote projects are listed but not read.
- A bot can link up to 20 projects.

This is the same layout Agent Tools uses (`.agents/skills`). One folder can therefore feed Orca bots live, a Claude Code plugin and a Codex install. No harness loads `.agents/INSTRUCTIONS.md` by itself, so the file never shows up twice in a coding session.

## Where it goes and what wins

Every new chat of a bot gets its instructions in this fixed order:

1. Orca Tools (built in)
2. Each linked bundle as `## Shared: <project name>`, in link order
3. SOUL.md
4. MEMORY.md
5. Orca Rules (built in)

Precedence, which the preamble also states to the agent:

- **SOUL.md wins over a shared bundle.** A bot can opt out of one shared line by saying so in its SOUL.
- **A later bundle wins over an earlier one.** Order is link order. To change it, unlink a project and link it again.
- **Orca Rules marked as overriding still override.** For example, the quiet marker applies "even where SOUL.md or MEMORY.md asks".

Bundles come from the bot's own links (`skillProjects`) only. Repos that a bot gets through a bound Orca Project add their skills but not their `INSTRUCTIONS.md`.

## Live updates

Running chats check the bot's bundles at the start of every turn, the same way they check SOUL.md. Each of these sends the chat an `[Orca shared rules update: …]` note on its next turn:

- an edited file
- a newly linked or unlinked project
- a change in link order

The note names what changed and replaces every earlier Shared section. If the read fails, the chat keeps its last good copy and Orca tries again on the next turn.

## CLI

```sh
orca bot instructions [--bot <name>] [--sources]   # print what a new chat is told
orca bot link   --project <selector> [--bot <name>] # link a project (same list as Settings)
orca bot unlink --project <selector> [--bot <name>]
```

- Run from inside a bot's chat, each command acts on that bot. Elsewhere, pass `--bot`.
- `--project` takes a project id, name or path, as `orca repo list` shows them. `unlink` also accepts the id of a project that Orca no longer has.
- `--sources` puts a source line above each section, for example `── SOUL.md  (/Users/you/.orca/bots/scout/SOUL.md)`. It also lists each linked project and whether its instruction file loaded.
- Linking an already-linked project, or unlinking one that isn't linked, changes nothing.
- A teammate's Orca can't change a bot's links.

The same view is in Bot Settings › Effective instructions. It is read-only.

## Conflict hints

The CLI output and the settings view both flag shared sections that the bot's SOUL.md repeats. A section is flagged when:

- its heading matches a SOUL.md heading once case and punctuation are dropped, or
- most of its words appear under a SOUL.md heading.

Text before a bundle's first heading counts as a section named after the bundle. The check is deliberately shallow. It catches a convention pasted into several SOULs, which then drifts. It doesn't detect rules that disagree.

## Sharing a bot

Sharing a bot still copies the skills from its linked projects into the package. That copy doesn't stay in sync. Shared instructions from linked projects aren't included: the recipient links their own bundle. The share card says so whenever the bot links any project.
