---
name: jcf
description: Use the @knpkv/jira-clockify CLI to track work across Jira and Clockify. Trigger when the user asks an agent to start, stop, discard, edit, inspect, or manually log time for Jira tickets; reconcile Clockify against Jira or recover forgotten time from local Claude Code and Codex sessions; configure Jira OAuth or Clockify API access; list current Jira tickets; set default Clockify project, billable flag, or JQL; or launch the jcf TUI.
---

# Jcf

Use the `jcf` binary to manage Jira-backed Clockify timers.

## Preconditions

- Connect the services a command needs: Jira with `jcf auth jira token` (an API token; OAuth is the advanced alternative) and Clockify with `jcf auth clockify setup`. A command that needs a missing one fails with that command and a non-zero exit.
- Use `jcf auth status` to check readiness.
- `jcf` uses the shared Jira CLI auth profile store; for multi-site Jira accounts, use `jira auth profiles` and `jira auth use <profile>` before timer operations when the `jira` binary is available. When the `atlassian` binary is available, prefer `atlassian profiles doctor` to confirm that Jira Clockify is using the intended `jira-cli` auth store and `atlassian auth refresh` for expired Jira tokens.
- Timer operations write to Clockify and may write Jira worklogs; confirm ambiguous ticket keys, durations, dates, and comments before running them.
- Use `jcf issue list --json` when an agent needs structured ticket data.

## Setup

```bash
jcf auth status
jcf auth jira token
jcf auth clockify setup

atlassian profiles doctor
atlassian auth refresh
```

Configure defaults:

```bash
jcf config show
jcf config set project
jcf config set billable
jcf config set jql 'assignee = currentUser() AND status != Done ORDER BY updated DESC'
jcf config reset
```

Configure which directories' Claude Code and Codex sessions may become proposed worklogs:

```bash
jcf config set session-root ~/dev/work
jcf config set session-root ~/dev/work --remove
jcf config set session-ticket ~/dev/work/docs PROJ-42
jcf config set idle-cap 300
```

## Timer Commands

Launch the TUI:

```bash
jcf
jcf tui
```

List available Jira tickets:

```bash
jcf issue list
jcf issue list --json
```

Start work:

```bash
jcf timer start PROJ-123
jcf timer start PROJ-123 --ago 15m
jcf timer start PROJ-123 --since 09:30
jcf timer start PROJ-123 --project <clockify-project-id> --billable
```

Stop or discard current work:

```bash
jcf timer status
jcf timer stop
jcf timer stop --project <clockify-project-id> --billable
jcf timer discard
```

Log completed work manually:

```bash
jcf timer log PROJ-123 --time 1h30m
jcf timer log PROJ-123 --time 45m --date 2026-06-24 --at 09:00 --comment "Pairing on release notes"
```

Edit the running timer:

```bash
jcf timer edit
```

## Reconcile Commands

Both forms are remote write commands: they create Clockify entries and Jira worklogs. Never run
either unattended. Confirm the window and the direction (or the agent) with the user first, and
prefer the read-only forms below when gathering information.

Compare the two sides and fill whichever is short:

```bash
jcf sync reconcile clockify-to-jira --day
jcf sync reconcile jira-to-clockify --week
jcf sync reconcile clockify-to-jira --since 2026-07-01 --until 2026-07-07
```

Recover time neither side recorded, using local Claude Code and Codex sessions as evidence:

```bash
jcf sync reconcile --agent claude --day
jcf sync reconcile --agent claude --week
jcf sync reconcile --agent claude --json
jcf sync reconcile --agent claude --day --calendar
jcf sync reconcile --agent claude --since 2026-11-04 --until 2026-11-18 --ticket RPS-1,RPS-2 --json
jcf sync reconcile --agent claude --since 2026-11-04 --until 2026-11-18 --ticket RPS-1,RPS-2 --yes
```

- `--agent` is a mode switch, not a direction. Passing both is a usage error.
- `claude` is the only supported agent mode; `--agent codex` fails. That mode reads in-scope Claude Code
  and Codex sessions as evidence.
- `--agent claude --json` is the read-only form: it writes exactly one JSON value to stdout, sends
  everything human-facing to stderr, and creates no Clockify entry or Jira worklog. Use it to
  inspect proposals before asking the user which to accept.
- Without `--json` or `--yes`, every row needs an interactive confirmation in the picker. With no terminal the
  picker reads no input and nothing is written.
- `--yes` writes every offered row without the picker, for a caller with no terminal. It still
  re-tallies inside the writer guard, skips rows already logged and rows not assigned to you, and
  prints each entry text before writing it. `--yes` with `--json` is a usage error. Ownership is
  not a hard gate: a ticket whose assignee jcf could not look up is admitted, so pass only keys you
  checked.
- `--ticket <KEY>` keeps only the rows for those Issue Keys, in the report and in writes. Repeat it or
  pass a comma list. Sessions no signal could place stay reported as unattributed. A `--ticket`
  with no key in it (`""`, `,`) is a usage error, never "every key": when your list comes out
  empty, don't run jcf.
- `--json --ticket` is a fast preview: the agent is asked only about sessions that mention a kept
  key, so time shared with the skipped sessions can come out larger or smaller than a full run
  gives it. The JSON says `"sharingExact": false` and stderr says so too. Don't log its numbers by
  hand. With `--yes`, `--ticket` asks about every session and writes exactly what a full run
  would, at full-run cost.
- Each confirmed Jira write prints `✓ posted <duration> to Jira (<seconds>s)`. The `+<d>` line above
  it is the plan; sum the `(<seconds>s)` of the posted lines to prove what Jira gained.
- Nothing is proposed for a directory outside the configured session roots, and a day with a timer
  still running is reported but never proposed. Stop the timer and re-run to log that day.
- Every picker row names the issue summary and assignee; `--json` carries both as `summary` and
  `assignee`. Rows are not listed above the picker — the picker rows _are_ the report.
- Written entries carry the issue title and an agent-written sentence saying what was done, read off
  the session prompts. Notes are asked for only about confirmed rows, and only when writing, so
  `--json` never spends a call on one. A row still writes when no note can be produced.
- `--calendar` adds an ASCII hour-by-hour grid of when the time was credited. `--json` carries the
  same information as a `blocks` array per proposal, with `startMs`, `endMs` and credited `seconds`,
  plus the issue `summary`. Sum `seconds`, not wall-clock bounds, for shared work.
- In `--json`, `ownershipWithheld` keeps rows assigned to someone else or unassigned, with a
  `reason`; `withheld` remains the separate confidence-floor list. Neither list is offered to write.
- In `--json`, `jiraUnseen` lists `{ ticketKey, day, seconds }` of session time on tickets Jira
  answers 404 for (deleted, or in a project this account cannot read). Never offered: Jira would
  refuse the worklog. Report them so the key can be checked or access requested.
- `--only clockify` or `--only jira` reads and writes one system, for when the other is not
  connected. `--json` names what was read in `sides` (`{ "clockify": true, "jira": false }`); a side
  that was not read reports zero deltas, which does not mean it holds the time. Without `--only`, a
  system that is not connected stops the run before anything is proposed.
- `--json`, `--calendar`, `--only`, `--yes` and `--ticket` are agent-mode flags; passing any without `--agent` is a usage
  error.
- Only messages the user typed count towards time; the agent's own output, its tool results, and
  prompts it sends its own subagents do not, so an unattended agent run credits at most the idle cap
  rather than the hour it ran for.
- If Jira cannot be read, the run fails rather than proposing time that may already be logged.
- Time worked on several issues at once is split equally between them, so a row's credited total can
  be lower than the clock ranges beneath it; the report names the active total and the shared amount.
- Each proposal shows the attribution signal behind it (`branch`, `path`, `standing`, `agent`).
  A branch name states intent, not fact: time spent on an unrelated fix while on a ticket branch is
  credited to that branch's ticket, so review the signal before confirming.

## Watch Command

```bash
jcf watch claude              # Runs until interrupted; writes as work settles
jcf watch claude --dry-run    # Prints what it would write, writes nothing
jcf watch claude --interval 60
```

- A long-running remote write command. Only start it when the user explicitly asks for live
  tracking, and say that it will keep writing until they stop it. Do not start it to answer a
  question — it never terminates on its own, so it cannot be used to gather information.
- `--dry-run` is the read-only form, but it still runs forever. To inspect unlogged work, use
  `jcf sync reconcile --agent claude --json` instead.
- It writes only branch-, path-, and standing-attributed blocks. Time only a coding agent could
  place is reported and left for `jcf sync reconcile --agent claude`.
- It writes a block once it has been quiet for one idle cap, so work in progress is never written.
  Nothing is written twice _on this machine_ — a proposal is always the gap the two sides still have,
  and the lease keeps a second local watch out. Two machines watching one Clockify account can still
  duplicate, because the lease is local to one machine.
- It covers time since it started, plus any stretch a previous watch reached but had not written —
  it leaves a cursor, so a restart resumes rather than dropping the block. A first run reaches back
  for nothing. Earlier work in the same day needs `jcf sync reconcile`.
- Only one watch writes at a time, per machine. Starting a second one prints who holds the lease and
  exits; do not start one to "check" on a running watch. After an ungraceful process death, verify no
  watch remains before manually removing `~/.jcf/watch.lease`; the file is never auto-taken-over.
- It stops itself if Jira rejects the login. Reconnect with `jcf auth jira token` and restart.

## Agent Workflow

1. Run `jcf auth status` and `jcf timer status` before changing timer state.
2. Use `jcf issue list --json` to resolve issue keys when the user gives a vague ticket description.
3. Verify the active Jira profile when the user names a Jira site/account or before posting worklogs; `atlassian profiles doctor` shows Jira Clockify as a consumer of the `jira-cli` auth store.
4. Prefer explicit flags for non-interactive work: issue key, duration, date, time, project id, billable flag, and comment.
5. If no timer is running, `jcf timer stop` may offer an interactive correction interval; use `jcf timer log` for deterministic manual logging.
6. To find unlogged work, read `jcf sync reconcile --agent claude --json` first and report the
   proposals to the user; only they should decide which rows to write. `--ticket <keys> --yes`
   writes every offered row for those keys in the window, so use it only when the user approves all
   of them (a sprint, a release). If they picked some rows (one day of a ticket), narrow `--since`
   and `--until` to exactly those days first. `--yes` recomputes the rows rather than replaying the
   preview: a `--ticket` preview's split is approximate, and a session that ended after the preview
   is new. So `--ticket <keys> --yes` fits only an approval of all time on those tickets and days,
   whatever amounts the write finds. When the user approved specific rows or amounts, have them pick
   in the terminal picker (`jcf sync reconcile --agent claude`, without `--json` or `--yes`) instead.
   Either way, compare each row the write prints with the preview and report every difference (a
   new row, another amount) to the user.
   There is no attribution cache, so a `--json` preview first pays every Coding Agent call twice.
   A row whose write is blocked with `manual review` waits on the user: tell them to run
   `jcf sync review --only <clockify|jira> --since <day> --until <day>` themselves in a terminal, with
   the same window. Never run it for them or try to clear the hold another way, including through a
   pseudo-terminal (`script`, a pty library): it refuses without a terminal on purpose. Only entries
   jcf wrote and read back by ID link to a session; older entries carrying a jcf session marker are
   ordinary time, so they hold once and need one review per window.
   A row shrinks or disappears when an entry on another ticket overlaps its session: that time was
   logged there. Report it as held, not as missing.
   A row that failed with `could not read it back as this write; manual recovery required` wrote
   time jcf could not confirm. Its source stays held, so rerunning does not write it again: report the
   row and the provider to the user and leave the entry for them to check.
