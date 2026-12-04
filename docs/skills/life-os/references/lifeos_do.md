# `lifeos_do`

Generated from the tool tables in `apps/api/src/mcp/`. **Do not edit by hand** — run `pnpm --filter @life-os/api gen:tools-doc` and commit the result; a test fails if this file and those tables disagree.

This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.

---

Mark something done: complete or dismiss a task, tick off a habit, log study time, or record that a reminder fired.

Address the thing by `id`, or by `name` and let Life OS find it: an exact title wins, otherwise a single substring match. Two matches is an error listing both rather than a guess.

`complete` needs `kind` — a task and a habit pay different XP. Dismissing is not completing: on a repeating task it ends the series, where a plain miss carries the chain on.

The handful of mutations that happen many times a day, kept as their own visible call rather than buried in a batch or a script — these are the ones the user should be able to see you make.

Name resolution refuses to guess, and that is deliberate: completing the wrong task spends the user's XP on it and tells them they did something they did not do. An exact title match wins; otherwise a single case-insensitive substring match is accepted; two matches is an error that lists both and asks you to choose.

Completing awards XP, may unlock achievements, fires any webhook subscribed to the event, and spawns the next occurrence if the task repeats — all in the one call, and all reported in the reply (`xpAwarded`, `totalXp`, `unlockedAchievements`, `nextOccurrence`).

Dismissing keeps the record: the row stays in history with `status: "dismissed"` rather than being deleted. On a repeating task it ends the series, because dismissing is the user reaching for the one clearing gesture every client offers and saying "stop showing me this" — a plain miss, by contrast, carries the chain on to the next occurrence.

`log_study` takes a `qualityFlag`: `normal`, `struggle`, `inspired`, `feynman` or `retrieval`. They are XP multipliers, and they are also the only record of how the session went, so pick the honest one.

`mark_notified` stamps `notifiedAt` so a reminder is not delivered twice. It is for the client that actually showed the notification.

## Parameters

| Parameter | Type | Required | Notes |
| --- | --- | --- | --- |
| `action` | `"complete" \| "dismiss" \| "log_study" \| "mark_notified"` | **yes** | complete — a task or a habit. dismiss — a task, without doing it. log_study — record a study session. mark_notified — a task's reminder has fired. |
| `kind` | `"task" \| "habit"` | no | What `id` or `name` refers to. Required for complete; defaults to task for dismiss and mark_notified. |
| `id` | `string` | no | The task or habit id. Give this or `name`. |
| `name` | `string` | no | The task title or habit name instead of an id. Exact match first, then a unique substring. |
| `note` | `string` | no | Recorded against the completion. |
| `title` | `string` | no | log_study: what was studied. Required for log_study. |
| `durationMinutes` | `number` | no | log_study: how long it took. |
| `qualityFlag` | `"normal" \| "struggle" \| "inspired" \| "feynman" \| "retrieval"` | no | log_study: inspired, feynman and retrieval pay a multiplier and escalate as special-event candidates. |
| `linkedConceptSlug` | `string` | no | log_study: what it was about. |

## Returns

```ts
{
  ok: boolean;
  action: "complete" | "dismiss" | "log_study" | "mark_notified";
  kind: string;
  id: string;
  title: string;
  xpAwarded?: number;
  totalXp?: number;
  currentStreak?: number;
  streakRecovered?: boolean;
  task?: Task;
  habit?: Habit;
  study?: StudySession;
  nextOccurrence?: Task | null;
  unlockedAchievements?: Achievement[];
  goalsAwaitingCelebration?: Celebration[];
}
```

## Type declarations

The 6 interfaces named in the return shape above: `Achievement`, `Celebration`, `Habit`, `StudySession`, `Task`, `Visibility`. Generated from the same table as the `outputSchema`, so a field here is a field the tool actually sends.

```ts
interface Achievement {
  id: string;
  key: string;
  title: string;
  description: string;
  emoji: string;
  xpBonus: number;
  unlockedAt: string | null;
}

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

/** The other noun, with today's state joined on. */
interface Habit {
  id: string;
  name: string;
  emoji: string;
  category: string;
  frequencyRule: string;
  scheduledTime: string | null;
  durationMinutes: number | null;
  preferredTimeWindow: string | null;
  anchor: string | null;
  linkedGoalId: string | null;
  isTiny: boolean;
  baseXp: number;
  extraXp: number;
  xpWeight: number;
  active: boolean;
  notes: string | null;
  themeColor: string;
  themeGraphic: "ring" | "liquid" | "tree" | "flame" | "none";
  iconKey: string | null;
  iconImageUrl: string | null;
  backgroundImageUrl: string | null;
  artOverlay: number | null;
  completedToday: boolean;
  todayLogId: string | null;
  currentStreak: number;
  longestStreak: number;
  history7: boolean[];
  totalCompletions: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  iconImageData?: string | null;
  backgroundImageData?: string | null;
}

interface StudySession {
  id: string;
  title: string;
  linkedBookSlug: string | null;
  linkedConceptSlug: string | null;
  durationMinutes: number | null;
  pages: number | null;
  qualityFlag: "normal" | "struggle" | "inspired" | "feynman" | "retrieval";
  note: string | null;
  generatedSummary: string | null;
  source: "agent" | "user";
  createdAt: string;
}

/** One of the two nouns. */
interface Task {
  id: string;
  kind: "task" | "study" | "review" | "reminder";
  title: string;
  subtitle: string | null;
  body: string | null;
  purpose: string | null;
  status: "active" | "done" | "dismissed" | "missed";
  activityTag: string | null;
  showAt: string | null;
  eventAt: string | null;
  durationMinutes: number | null;
  remindAt: string | null;
  notifiedAt: string | null;
  repeatRule: "none" | "daily" | "weekly" | "spaced";
  repeatIndex: number;
  repeatOffsetsDays: number[] | null;
  xpOnComplete: number;
  webhookOnComplete: boolean;
  webhookOnInteract: boolean;
  resources: {
    label: string;
    url: string;
    kind?: string;
  }[];
  cardStyle: unknown | null;
  habitId: string | null;
  linkedTaskId: string | null;
  slot: number | null;
  emoji: string | null;
  themeColor: string | null;
  imageUrl: string | null;
  iconImageUrl: string | null;
  ctaLabel: string | null;
  ctaLink: string | null;
  control: unknown | null;
  progress: number;
  sound: boolean;
  flash: boolean;
  source: "agent" | "user";
  meta: unknown | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  imageData?: string | null;
  iconImageData?: string | null;
  svg?: string | null;
  visibility?: Visibility | null;
}

/** Why a task is or is not in the lists. */
interface Visibility {
  state: "visible" | "hidden_until_show_at" | "not_active";
  visibleFrom: string | null;
  visibleInMinutes: number | null;
  note: string;
}
```

## Effect

`write` — changes data. Goals are re-evaluated once when the call finishes, and anything newly met comes back in `goalsAwaitingCelebration`.
