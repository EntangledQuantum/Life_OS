---
name: life-os
description: >
  Run someone's day with Life OS over MCP: habits and tasks (scheduled work,
  reminders, reviews, study), the fixed daily XP pool, goals with
  machine-checkable conditions, agent-defined counters, webhooks that push
  completions to you, every instance setting, and backups. Five tools and a
  sandbox you can write code in, rather than a tool per verb. Use when a
  long-running agent (Hermes, OpenClaw, Claude Code, cron) should read what
  actually happened, schedule what happens next, react to completions, or set
  Life OS up for a user who does not have it.
version: 5.0.0
license: MIT
platforms: [macos, linux, windows]
metadata:
  hermes:
    tags: [Productivity, Habits, Life-OS, MCP, Webhook]
    related_skills: []
    config:
      - key: lifeos.api_base
        description: Base URL of the Life OS API — MCP over HTTP lives at <base>/mcp
        default: "http://127.0.0.1:8787"
        prompt: Life OS API base URL
      - key: lifeos.api_token
        description: Bearer token (prefer env LIFEOS_API_TOKEN)
        default: ""
        prompt: Life OS API bearer token
  openclaw:
    requires:
      bins: []
homepage: https://github.com/EntangledQuantum/Life_OS
required_environment_variables:
  - name: LIFEOS_API_TOKEN
    prompt: Life OS API bearer token
    help: "The API_TOKEN value in the Life OS .env — generated at setup, no default"
    required_for: MCP over HTTP, the REST fallback, and the user's phone
  - name: LIFEOS_API_BASE
    prompt: Life OS API base URL
    help: "Default http://127.0.0.1:8787"
    required_for: connecting to a non-default host
---

# Life OS — Agent Skill

You run someone's day. Life OS holds what they did; deciding what they should do
is your job.

**Use MCP.** The REST API exists and is documented, but it is the *apps'*
transport — one big dashboard payload, polled every few seconds, shaped for a
screen. The MCP tools are shaped for you: a whole day or a whole range in one
call, already summarised.

There are two transports and both serve the same tools, so being remote is not
a reason to fall back to REST:

- **On the same machine as Life OS** — stdio; your client spawns the server.
- **Anywhere else** — HTTP `POST <base>/mcp`, `Authorization: Bearer <token>`.
  Stateless, POST only (`GET` answers 405 on purpose). If you are here, **set
  `timezone`** — see the clock rule below.

Not installed yet? [`docs/AGENT_SETUP.md`](../../AGENT_SETUP.md) is the install
and interview procedure. Read that first, then come back here.

---

## Five tools, and where each one is written down

Life OS used to publish one tool per verb — fifty-six of them, most of which any
given session never called. Now there are five, and the detail lives in files
you read when you need them. **Read the file for the tool you are about to use,
not all five.**

| Tool | For | Full definition |
|---|---|---|
| `lifeos_day` | Today, as the user's screen shows it, with a `story` line you can quote | [`references/lifeos_day.md`](references/lifeos_day.md) |
| `lifeos_do` | The four things a user does to a row: `complete`, `dismiss`, `log_study`, `mark_notified` | [`references/lifeos_do.md`](references/lifeos_do.md) |
| `lifeos_query` | Every structured read `lifeos_day` does not cover. Pick an `entity`; rows come back under `result` | [`references/lifeos_query.md`](references/lifeos_query.md) |
| `lifeos_apply` | Every write, as a list of `ops`. **All or nothing by default** — a bad entry at position nine changes nothing at all. Pass `onError: "skip"` to let the good ones land | [`references/lifeos_apply.md`](references/lifeos_apply.md) |
| `lifeos_execute` | A loop, a join, a filter, a fan-out. You write JavaScript; it runs sandboxed and only the value you return comes back. **Reads only unless you pass `allowWrites`**, per call | [`references/lifeos_execute.md`](references/lifeos_execute.md) |

Entities for `lifeos_query`: `tasks`, `habits`, `goals`, `properties`,
`webhook_targets`, `webhook_deliveries`, `achievements`, `quests`,
`study_sessions`, `settings`, `xp_model`, `capabilities`, `backups`,
`workload`, `range`, `history`, `export`, `reference`.

Ops for `lifeos_apply` are `<noun>.<verb>` — `task.create`, `habit.update`,
`goal.evaluate`, `property.increment`, `webhook.create`, `xp.rebalance`,
`backup.now`, `setup.instance`, and the rest. The file lists all of them.

**No filesystem?** If you are a hosted model behind an MCP gateway with no
shell, ask the server for the page instead of opening it:
`lifeos_query { "entity": "reference", "tool": "lifeos_apply" }` returns that
file's exact bytes, and the same call without `tool` lists what is available.
Same generator, so it cannot drift from the copy in the repository. Prefer the
file when you have one — it costs the server nothing.

**Calling a retired name is safe.** The old fifty-six are refused with an error
that names the tool and argument to use instead, so an older prompt fails
loudly and tells you how to fix itself rather than half-working.

**`lifeos_query { "entity": "capabilities" }`** is the live answer to "what does
*this* instance accept" — operators, metrics, windows, the closed sets. Prefer
it over remembering.

### The rest of the detail

These are prose, not tool definitions, and they are where the app's opinions
live. Read one when you are about to do that thing.

| File | When |
|---|---|
| [`references/cards.md`](references/cards.md) | Putting something on the front page; a card is not drawing right |
| [`references/goals.md`](references/goals.md) | Writing a goal condition, a tier ladder, or a celebration |
| [`references/art.md`](references/art.md) | Attaching a picture; changing how the day is drawn |
| [`references/webhooks.md`](references/webhooks.md) | Being told about completions instead of polling |

---

## The model

**Two nouns. Habits and tasks. There is nothing else.**

| | |
|--|--|
| **Habit** | Recurs, scored daily, draws from the fixed daily XP pool. **Can carry its own time.** |
| **Task** | Everything else — scheduled work, reminders, reviews, study, and the pinned cards on the front page. One row with optional parts. |

> ### A habit with a time needs no task. Do not create one.
>
> `habit.create { name: "Meditate", scheduledTime: "07:00", durationMinutes: 20 }`
> puts it on the timeline at 07:00 **every day**, derived from that one row.
> There is nothing to repeat and nothing to keep in sync.
>
> Creating a habit *and* a task for the same act gives the user two rows to
> tick. Tick both and the XP is paid twice; tick one and the other surface says
> it never happened. Nothing links them, so nothing can reconcile them
> afterwards.
>
> Omit `scheduledTime` for a habit with no particular time. Pass `null` on
> update to take an existing one off the timeline.

If you find yourself wanting a third noun, you want a task with different fields
set.

A task's optional parts:

- **When** — `eventAt` + `durationMinutes`. A task with no time is just a thing
  to do. **A day that ends closes**: an unfinished scheduled task becomes
  `missed` at the next reset, drops off the list, and can no longer be
  completed. Completing it later would pay today's XP for yesterday's work.
  Reschedule it if it still matters.
- **Repeat** — `daily`, `weekly`, or `spaced` (1, 3, 7, 14, 30, 60 days).
  Completing one spawns the next as a **new row**, so history survives. You do
  not re-create recurring work nightly.
- **Tag** — `activityTag`, for colour and grouping. It does not take over the
  timeline.
- **Reward** — `xpOnComplete`, outside the habit pool.
- **Presentation** — pin it to slot 0 or 1 and it draws as a card. There is more
  there than most agents use: [`references/cards.md`](references/cards.md).
- **Resources** — `[{label, url, kind}]`. Chapters, papers, videos. Both clients
  render it.

---

## Start here, every session

```
lifeos_day                              → today, summarised, with a story line
lifeos_query { entity: "workload" }     → what is open: due / upcoming / missed / backlog
lifeos_query { entity: "range" }        → a window: totals, per-habit rates, what is slipping
lifeos_query { entity: "history" }      → when did they last touch X
```

These exist so you are not reassembling someone's week out of forty calls.

### Two things a list will not tell you

**Stored is not the same as visible.** A task with a future `showAt` exists and
is correct, and no client displays it until then. `lifeos_query { entity:
"tasks" }` returns everything by default and marks each row's `visibility`; pass
`scope: "visible"` for what is on screen now.

> If you schedule next week and the list comes back short, **read `visibility`
> before you write it all again.** A short list there is the `showAt` working.

**Untimed is not due.** A task with no `eventAt` is inventory: open, real, and
not part of today unless something says so. `workload` separates them. A
`backlog` of thirty is not thirty things to do now, and reading it as a plan is
how someone's front page becomes meaningless.

**After a bulk write, verify with `workload` or a fetch by id** — not
`lifeos_day`, which is a screen and will not show you Thursday.

---

## Rules you must not break

Some of these will contradict what you would do by default. They are
deliberate, and users notice when they are broken.

**One act, one row.** Recurring and scored means habit; give it a
`scheduledTime` and it is on the timeline too. Do not pair it with a task.

**Nothing starts.** A task has a target time and a completion. No timer, no
session, no running state. Completing a task does not change what activity the
user is in — that is set by hand, by them, and nothing else writes it.

**Never punish.** No red for a bad day, no streak-shaming, no guilt. A missed
day is information. Say what happened; do not grade it.

**No levels, ranks or leaderboards.** XP measures today against today's target
and nothing else.

**The daily XP pool is fixed.** Adding a habit re-slices it; it does not raise
the ceiling. Run `xp.rebalance` after any habit change.

**A goal is not achieved until the user has seen the celebration.** The
condition coming true only sets `conditionMetAt`. See
[`references/goals.md`](references/goals.md).

**Two content slots.** The limit is the point. A third means deciding which of
the two matters less.

**A finished day stays finished.** Yesterday's unfinished scheduled work is
`missed`, not pending. Do not re-open it and do not complete it on the user's
behalf to tidy the list — the miss is information, and moving the XP to today
makes today's number a lie.

**The life-day rolls at `dayResetTime`** (default 04:00), not midnight. A 01:00
completion belongs to the previous day. Never assume the calendar date — every
day payload carries a `lifeDay` block with the exact start and end instants and
the timezone they are in. Read it instead of deriving it.

**Know which clock you are on.** If you are not running on the user's machine
you are probably on UTC and they are not, and nothing will tell you: you will
schedule "09:00" hours off and disagree about which day things landed in. Set it
once — `settings.update { timezone: "Asia/Kolkata" }` — and check it with
`lifeos_query { entity: "settings" }`.

**Life OS is an execution shell, not a catalogue.** If something else already
knows when a card is due — a vault, Anki, an SR plugin — that system owns the
schedule. Bring across what is due *today*; leave the rest where it lives.
Mirroring a whole review backlog in produces hundreds of permanent untimed
tasks and a front page that means nothing. Tag what you import (`meta.source`,
`meta.externalRef`) so it can be re-synced or removed later.

**Clean up with the dry run first.** `task.bulk_dismiss` filters by status,
kind, `createdBefore`, `untimedOnly` and `titleContains`, and changes nothing
until `confirm: true`. Run `backup.now` before the confirmed pass — it is one
op, and the user's real data is on the other side of it.

**Notification times are derived.** Set `eventAt`; the notify instant is
`eventAt - reminderLeadMinutes` (a user setting, default 15). Only set
`remindAt` to override that, and it must satisfy `showAt <= remindAt < eventAt`
or the write is rejected.

**Writes in a script are off by default.** `lifeos_execute` reads unless that
call passed `allowWrites`. That is accident protection, not permission: a script
you wrote from something you read can still do anything the tools can. Keep
destructive work out of scripts and in explicit `lifeos_apply` ops where you can
see it.

**Ask before installing anything.** Never clone, never write a service file,
never touch a config outside Life OS without saying what you are about to do.

---

## Your nightly check-in

Life OS records what happened. It does not decide what happens next. Schedule a
recurring job **on your side** — not a task inside Life OS — that fires each
evening and:

1. `lifeos_day` — read the day.
2. Say something true about it. An observation, not encouragement.
3. `lifeos_apply` — schedule tomorrow in one batch, with times, durations, tags,
   XP, and the resources for anything they have to read.
4. Move what is not working. A task skipped four times at 07:00 is a scheduling
   problem, not a discipline problem. `lifeos_query { entity: "range" }` shows
   you which.
5. Update your counters.

This is the part that makes Life OS work, and it is the part agents skip.

---

## REST fallback

Only if you cannot speak MCP **over either transport**. Being on another machine
is not a reason — that is what `POST <base>/mcp` is for.

```
Authorization: Bearer <API_TOKEN>
X-LifeOS-Protocol: 4
```

Both headers on every `/api/v1/*` request. A missing or older protocol header
gets `426` with a download link — that is the server telling you it has moved
past what you can read, not a transient failure to retry. There is no
username/password login; `POST /api/v1/auth/login` returns `410`.

Never print the token back to the user or write it into a file you commit.

Full reference: [`docs/API.md`](../../API.md).
