# `lifeos_apply`

Generated from the tool tables in `apps/api/src/mcp/`. **Do not edit by hand** — run `pnpm --filter @life-os/api gen:tools-doc` and commit the result; a test fails if this file and those tables disagree.

This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.

---

Create, change or delete anything: tasks, habits, goals, counters, webhook targets, achievements, quests, settings, XP rules, or a whole fresh-instance setup — as one batch that either all lands or none of it does.

**All or nothing by default.** Every operation is checked before anything is written and the writes then run in one transaction, so a batch with a bad entry at position nine changes nothing at all. Pass `onError: "skip"` to let the good entries land instead.

`dryRun: true` reports what would happen without writing. `task.bulk_dismiss` is its own dry run and changes nothing until `confirm: true`.

The fields each of the twenty-six operations takes are in the reference — one sent with the wrong fields is refused by name, so it is worth the read.

Every write that is not an everyday completion. Send one operation or thirty; this is how you schedule a week, define a goal ladder and the counter it reads in a single call, or reshape an instance.

How the atomicity is done, since it decides what a failure leaves behind: every operation is validated before any of them is written, and the writes then run inside one SQLite transaction. A refusal in the first phase writes nothing because nothing has been written yet; a failure in the second rolls the transaction back and says which operation it was. `results` reports one entry per operation, in the order they were sent, each with its index.

`onError: "skip"` trades that for progress: each operation gets its own savepoint, the good ones land, and the rejections come back in `results` with their index. It is what to use for an import where one bad row should not discard thirty good ones.

Two operations run *after* the transaction commits, because they cannot run inside one: `backup.now` is a `VACUUM INTO` on a second connection, and `webhook.test` leaves the machine. Both appear in `results` as normal.

`dryRun: true` validates and reports what would happen without writing. `task.bulk_dismiss` is its own dry run as well, and changes nothing until you pass `confirm: true` inside the operation — take a backup first with `backup.now`.

Fields per operation:
- `task.create` — `title`, plus any writable Task field. Ordering rule: showAt <= remindAt < eventAt. `repeatRule` daily|weekly|spaced needs an eventAt and makes Life OS schedule the next occurrence itself.
- `task.update` — `id`, plus any task.create field, plus `status` and `progress`.
- `task.delete` — `id`. Prefer `status: "dismissed"` — deleting loses the record.
- `task.bulk_dismiss` — status, kind, createdBefore, untimedOnly, titleContains, confirm. Dry run unless confirm is true.
- `habit.create` — `name`, plus any writable Habit field. `scheduledTime` (HH:mm) puts it on the timeline every day from this one row — do not also create a task for it.
- `habit.update` — `id`, plus any habit.create field, plus `active`. A null scheduledTime takes it off the timeline. This is also how you set the theme.
- `habit.delete` — `id`. Soft delete.
- `goal.create` — `title`, plus any writable Goal field: condition, autoCheck, whyItMatters, targetDate, art, and `tiers` (at most 5, bottom rung first — each rung a complete GoalTier of its own).
- `goal.update` — `id`, plus any goal.create field, plus `status`. Sending `tiers` replaces the ladder.
- `goal.delete` — `id`.
- `goal.evaluate` — Nothing. Forces a re-check now and returns every goal's progress and condition trace.
- `property.define` — `key` (lower_snake_case) and `label`, plus kind, value, textValue, unit, description.
- `property.set` — `key`, plus value, textValue, label, unit, description.
- `property.increment` — `key`, and `by` (default 1). Defines the property on first use.
- `property.delete` — `key`.
- `webhook.create` — `name` and `url`, plus preset (hermes signs an HMAC and needs a secret; openclaw sends a bearer token; generic sends X-LifeOS-Secret), secret, events (omit for everything).
- `webhook.update` — `id`, plus any webhook.create field, plus `active`.
- `webhook.delete` — `id`.
- `webhook.test` — `id`. Sends a throwaway event, after the batch commits — it leaves the machine.
- `achievement.create` — `key`, `title`, `description`, plus emoji and xpBonus.
- `quest.inject` — `title`, plus description, targetCount, xpBonus, forDate.
- `settings.update` — Any Settings field. You do not need to ask before tuning these.
- `xp.update_rules` — dailyXpTarget (the fixed daily pool), growthStyle (sprout|orb), baseMultipliers. Changing the target rebalances every habit's baseXp. There are no levels.
- `xp.rebalance` — Nothing. Re-slices dailyXpTarget across active habits by xpWeight.
- `backup.now` — Nothing. Snapshots the database and prunes old snapshots, after the batch commits.
- `setup.instance` — replaceHabits, habits, dailyXpTarget, growthStyle, settings, agentName, agentSetupCard. For a fresh clone.

## Parameters

| Parameter | Type | Required | Notes |
| --- | --- | --- | --- |
| `ops` | `{ op: "task.create" \| "task.update" \| "task.delete" \| "task.bulk_dismiss" \| "habit.create" \| "habit.update" \| "habit.delete" \| "goal.create" \| "goal.update" \| "goal.delete" \| "goal.evaluate" \| "property.define" \| "property.set" \| "property.increment" \| "property.delete" \| "webhook.create" \| "webhook.update" \| "webhook.delete" \| "webhook.test" \| "achievement.create" \| "quest.inject" \| "settings.update" \| "xp.update_rules" \| "xp.rebalance" \| "backup.now" \| "setup.instance"; }[]` | **yes** | The operations, in order. Each is `{op: "<name>", ...fields}` — see the field list above. |
| `onError` | `"rollback" \| "skip"` | no | rollback (default) — one failure refuses the whole batch. skip — apply what works and report the rest. |
| `dryRun` | `boolean` | no | Validate and report without writing anything. |

## Returns

```ts
{
  ok: boolean;
  applied: number;
  failed: number;
  dryRun: boolean;
  onError: "rollback" | "skip";
  results: OpResult[];
  error?: string;
  goalsAwaitingCelebration?: Celebration[];
}
```

## Type declarations

The 2 interfaces named in the return shape above: `Celebration`, `OpResult`. Generated from the same table as the `outputSchema`, so a field here is a field the tool actually sends.

```ts
/**
 * Met, but the user has not watched the animation, so the goal is not
 * finished.
 */
interface Celebration {
  id: string;
  title: string;
  conditionMetAt: string | null;
  note: string;
}

/** index is the operation's position in ops. */
interface OpResult {
  index: number;
  op: string;
  ok: boolean;
  id?: string;
  title?: string;
  result?: unknown;
  error?: string;
}
```

## Effect

`write` — changes data. Goals are re-evaluated once when the call finishes, and anything newly met comes back in `goalsAwaitingCelebration`.
