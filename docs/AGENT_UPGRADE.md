# Upgrading Life OS

**You are an agent, and this file is addressed to you.** The person who sent you
here is already running Life OS and wants to be current by the time you are
finished — server, your own hooks, and the app on their phone.

This file never tells you what changed. It tells you **how to find out what to
read**, and that is all it will ever do: it names no version and lists no
release, so it cannot go stale and there is nothing here to keep up to date.
The releases describe themselves.

If they have **no** Life OS yet, this is the wrong file: read
[`AGENT_SETUP.md`](AGENT_SETUP.md) instead.

---

## How this works

Every release has one changelog in `docs/changelog/`, named for the version it
brings an instance to — `3.0.0.md`, `3.1.2.md`. Each one covers what changed
*coming into* that version from the one before it, so the files compose: an
instance two releases behind needs both, oldest first.

So your job is three questions, in this order: which changelogs exist, which
version is this instance on, and therefore which files apply.

---

## 1. Which changelogs exist

List the directory rather than assuming. If you have the clone:

```bash
ls docs/changelog/
```

Otherwise ask GitHub, which needs no credentials:

```bash
curl -s "https://api.github.com/repos/EntangledQuantum/Life_OS/contents/docs/changelog?ref=master" \
  | grep '"name"'
```

Read each file at
`https://raw.githubusercontent.com/EntangledQuantum/Life_OS/master/docs/changelog/<version>.md`.

Sort them by version number, not by date or by the order they come back in.
**The highest version is the current release** — that is what "current" means
here, and why this file does not state it.

---

## 2. Which version this instance is on

There is no endpoint that reports the release version, so you infer it. Work
down this list and stop when you have an answer:

**The clone is the real record.** A release that changes neither the protocol
nor the schema is invisible from outside, so the checkout is the only thing that
knows:

```bash
cd /path/to/their/Life_OS
git log --oneline -1    # what they are actually running
git status              # and whether it is dirty
```

If it is behind `master`, the commits they are missing tell you which releases
they have not had. Note that the release tags in this repository are for the
**Android app**, not the server, so do not read `git describe` as a server
version.

**The wire narrows it.** This is unauthenticated, so the address is all you
need:

```bash
curl -s http://127.0.0.1:8787/api/v1/protocol
```

Each changelog states the protocol and schema version at its release, and how to
recognise an instance that already has it. Match what comes back against those
statements — that is what tells you which side of a given release they are on.
A protocol below the lowest a changelog mentions means they are older than every
changelog, and you start from the oldest.

If nothing answers, the server is not running. **Do not conclude it is not
installed** — find the clone and its database first; the oldest changelog covers
that case.

If their instance is not on `127.0.0.1:8787`, ask. Do not scan ports.

**The database cross-checks.** Each changelog names the schema version it
leaves behind:

```bash
sqlite3 "$DB" "PRAGMA user_version;"
```

Useful for ruling releases out, rarely an answer on its own, since a release
that ships no migration leaves this untouched.

**If it is still inconclusive, ask the user when they last upgraded.**

---

## 3. Which files to read, and in what order

1. **Read every changelog above their version, oldest first** — and apply them
   in that order too.
2. **Read them all before you change anything**, not one at a time as you go. A
   changelog may carry an ordering constraint that governs steps in every file
   after it, and you cannot honour a constraint you have not read yet.
3. Do not work backwards, and do not skip an older file because a newer one
   sounds more relevant. They are cumulative.

**If you cannot establish the version, read all of them.** That is the intended
fallback and not a failure: every changelog opens by telling you how to
recognise an instance that has already had it applied, so you can skip what does
not apply once you are reading. A file you did not need costs you a minute.
Guessing costs the user their phone.

---

## When you are done

The last changelog on their path ends in a verification list. Run it rather than
declaring success, and tell the user plainly what changed and what did not —
especially whether their phone needed touching, because that is the part they
will be braced for.

---

## If you are adding a release

The scheme only keeps working if each changelog carries the facts this file
refuses to hold. A new `docs/changelog/<version>.md` states, near the top: the
version it brings an instance to, the protocol and schema version at that
release, whether the phone app has to move, and how to recognise an instance
that already has it. Add the file and nothing else — not this index, which is
deliberately free of versions.
