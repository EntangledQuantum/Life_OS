# Upgrading Life OS

**You are an agent, and this file is addressed to you.** The person who sent you
here is already running Life OS and wants to be current by the time you are
finished — server, your own hooks, and the app on their phone.

This file does not tell you how to upgrade. It tells you **which documents to
read**, because that depends on the version they are on. Each release has a
changelog in `docs/changelog/` saying what changed coming into it, and the files
compose: do the ones between where they are and where they are going, in order.

If they have **no** Life OS yet, this is the wrong file: read
[`AGENT_SETUP.md`](AGENT_SETUP.md) instead.

**The current version is 3.0.1.**

---

## The changelogs

In order. Each one covers what changed *coming into* that version from the one
before it.

| Version | What changed | Read |
|---|---|---|
| **3.0.1** | The MCP tool surface was redesigned. No protocol change, no migration, no phone reinstall — it affects you and your hooks, not the user's devices. | [`changelog/3.0.1.md`](changelog/3.0.1.md) |
| **3.0.0** | The sync protocol. Clients ask only for what changed; the server speaks protocol 4 and refuses every 2.x client outright, so the server and the phone app have to move together. Migration 15, phone schema 4 → 5. | [`changelog/3.0.0.md`](changelog/3.0.0.md) |

---

## How to choose

1. **Work out which version their instance is on** (next section).
2. **Read every changelog above that version, oldest first** — and do them in
   that order too. A 2.x instance gets `3.0.0.md` and then `3.0.1.md`; a 3.0.0
   instance gets only `3.0.1.md`.
3. **Read them all before you change anything**, not one at a time as you go.
   3.0.0 in particular has an ordering constraint — the APK has to be on the
   phone before the server moves — that governs steps in every file after it.

**If you cannot establish the version, read all of them.** That is the intended
fallback, not a failure: each changelog opens by telling you how to recognise an
instance that has already had it applied, and skipping a file you do not need
costs you a minute of reading. Guessing costs the user their phone.

Do not do the changelogs in reverse, and do not skip an older one because the
newer one sounds more relevant. They are cumulative.

---

## Which version is an instance on

**There is no endpoint that reports the release version.** `/health` returns
service, storage mode, host and whether it is LAN-exposed, but no version
number, and there is no `/api/v1/info`. So you infer it, in this order:

**1. Ask the protocol endpoint.** Unauthenticated, so you need nothing but the
address:

```bash
curl -s http://127.0.0.1:8787/api/v1/protocol
```

| What comes back | What it means |
|---|---|
| `{"protocol":4,"minProtocol":4}` | Some **3.0.x**. Go to step 2 to narrow it. |
| `{"protocol":3,…}` or lower | **2.x or older.** Start at `3.0.0.md` and do the whole path. |
| 404, but `/health` answers | Older than the protocol endpoint. Treat as 2.x or older. |
| Nothing answers | The server is not running. Do not conclude it is not installed — find the clone and its database first. `3.0.0.md` §1 covers this. |

If their instance is not on `127.0.0.1:8787`, ask. Do not scan ports.

**2. Narrow within 3.0.x from the clone, because the wire cannot.** Protocol 4
and schema 15 are the same in 3.0.0 and 3.0.1 — a patch release that changes
neither is invisible to a client by design. The clone itself is the only record:

```bash
cd /path/to/their/Life_OS
git log --oneline -1          # what they are actually running
git status                    # and whether it is dirty
```

Compare that against the repository's history. If the clone is behind `master`,
the commits they are missing tell you which changelogs still apply. The release
tags in this repository are for the **Android app** (`android-v3.0.0`), not the
server, so do not read `git describe` as the server's version.

**3. If that is inconclusive, do not guess.** Ask the user when they last
upgraded, or fall back to reading all the changelogs as above. The schema
version is a useful cross-check but not an answer on its own:

```bash
sqlite3 "$DB" "PRAGMA user_version;"    # 15 for every 3.0.x
```

A number below 15 means they are pre-3.0.0 regardless of what anything else
says.

---

## When you are done

The last changelog on their path ends in a verification list. Run it rather than
declaring success, and tell the user plainly what changed and what did not —
especially whether their phone needed touching, because that is the part they
will be braced for.
