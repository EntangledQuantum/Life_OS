# `lifeos_day`

Generated from the tool tables in `apps/api/src/mcp/`. **Do not edit by hand** — run `pnpm --filter @life-os/api gen:tools-doc` and commit the result; a test fails if this file and those tables disagree.

This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.

---

What happened today, or on any past day: the schedule, tasks, habits, XP against target, streaks, study time, the improvement pulse, and today against yesterday — all in one call.

`sections` trims the reply; the default is the day as a person would describe it (summary, agenda, pulse, vsYesterday, habits, tasks). `goals` and `dashboard` are opt-in, and `pulse`, `vsYesterday` and `dashboard` are omitted for a past `date`.

A day runs from `dayResetTime` (04:00 by default), not midnight, so 01:00 belongs to the day before — `lifeDay` reports the exact stretch and the zone.

Data-URI pictures are stripped, and `artOmitted` marks a row that had one.

This is the call to reach for whenever you need to know how the user is doing or want to talk to them about their day. `story` is a line you can quote; everything else is the evidence behind it.

The life-day is the rule agents get wrong most often. It is not a timezone offset: it is the hour the user considers the day to turn over, which for someone who works at night may be any hour at all. Everything in the reply is counted against it — XP, streaks, what `today` means — so a task completed at 02:00 lands on the day before, exactly as the user would describe it.

`sections` is how to keep the reply small. `goals` adds the goal list with live progress and condition traces. `dashboard` is the entire front-page payload — every habit, goal, quest, achievement, timeline block and series the user's own screen renders — and it is the one section that comes back verbatim, pictures and all, because the point of it is to be exactly what the user is looking at.

`pulse`, `vsYesterday` and `dashboard` only mean anything about today. Ask for them on a past `date` and they are left out with `note` saying why, rather than being computed against the wrong day.

A past day is answered from its stored summary row, so it stays available after the day itself has rolled over. `story` is generated from that evidence and is meant to be quotable to the user as it stands.

## Parameters

| Parameter | Type | Required | Notes |
| --- | --- | --- | --- |
| `date` | `string` | no | YYYY-MM-DD. Defaults to today — the life-day, which rolls at dayResetTime. |
| `sections` | `("summary" \| "agenda" \| "pulse" \| "vsYesterday" \| "habits" \| "tasks" \| "goals" \| "dashboard")[]` | no | Which parts to return. Default summary, agenda, pulse, vsYesterday, habits, tasks. |

## Returns

```ts
{
  date: string;
  lifeDay: LifeDay;
  story?: string;
  summary?: DaySummary;
  agenda?: AgendaItem[];
  anytime?: AgendaItem[];
  counts?: {
    total: number;
    done: number;
    timed: number;
    anytime: number;
  };
  pulse?: Pulse;
  vsYesterday?: VsYesterday;
  habits?: Habit[];
  tasks?: {
    current: Task[];
    dueReminders: Task[];
    open: Task[];
  };
  goals?: Goal[];
  dashboard?: unknown;
  note?: string;
  goalsAwaitingCelebration?: Celebration[];
}
```

## Type declarations

The 11 interfaces named in the return shape above: `AgendaItem`, `Celebration`, `DaySummary`, `Goal`, `GoalTier`, `Habit`, `LifeDay`, `Pulse`, `Task`, `Visibility`, `VsYesterday`. Generated from the same table as the `outputSchema`, so a field here is a field the tool actually sends.

```ts
/**
 * One row of the day; source says whether to complete a habit or a task, and
 * refId is its id.
 */
interface AgendaItem {
  id: string;
  source: "habit" | "task";
  refId: string;
  title: string;
  subtitle: string | null;
  emoji: string | null;
  activityTag: string | null;
  kind: "task" | "study" | "review" | "reminder" | null;
  at: string | null;
  durationMinutes: number | null;
  startHour: number | null;
  endHour: number | null;
  state: "upcoming" | "now" | "done" | "overdue" | "anytime";
  done: boolean;
  xp: number;
  streak: number | null;
  habitId: string | null;
  themeColor: string | null;
  iconImage: string | null;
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

/** story is a line you can quote; the rest is the evidence. */
interface DaySummary {
  date: string;
  lifeDay: LifeDay;
  story: string;
  xp: {
    earned: number;
    target: number;
    efficiencyPct: number;
  };
  habits: {
    done: number;
    total: number;
    completed: string[];
    missed: string[];
  };
  tasks: {
    scheduled: number;
    scheduledDone: number;
    completed: {
      title: string;
      at: string;
      late: boolean;
      wasScheduled: boolean;
    }[];
    missed: {
      title: string;
      at: string;
    }[];
    dismissed: string[];
  };
  study: {
    minutes: number;
    sessions: {
      title: string;
      minutes: number;
    }[];
  };
  lived: {
    activity: string;
    from: string;
    to: string | null;
  }[];
}

/** achieved is only reached after the user has watched the celebration. */
interface Goal {
  id: string;
  title: string;
  description: string | null;
  status: "active" | "paused" | "achieved" | "abandoned";
  targetDate: string | null;
  whyItMatters: string | null;
  progressPct: number;
  ownerKind: "agent" | "user";
  condition: unknown | null;
  autoCheck: boolean;
  conditionMetAt: string | null;
  celebrationSeenAt: string | null;
  celebrationPending: boolean;
  conditionDetail: string[];
  emoji: string;
  themeColor: string;
  iconImageUrl: string | null;
  backgroundImageUrl: string | null;
  artOverlay: number | null;
  tiers: GoalTier[];
  currentTier: GoalTier | null;
  nextTier: GoalTier | null;
  pendingTier: GoalTier | null;
  createdAt: string;
  updatedAt: string;
}

/** One rung of a goal's ladder; rank 1 is reached first. */
interface GoalTier {
  id: string;
  goalId: string;
  rank: number;
  label: string;
  title: string | null;
  description: string | null;
  condition: unknown | null;
  theme: "spark" | "ember" | "gold" | "frost" | "aurora" | "void";
  themeColor: string | null;
  emoji: string | null;
  progressPct: number;
  metAt: string | null;
  celebrationSeenAt: string | null;
  celebrationPending: boolean;
  conditionDetail: string[];
  createdAt: string;
  updatedAt: string;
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

/**
 * The day starts at dayResetTime (04:00 by default), not midnight, so 01:00
 * belongs to the day before.
 */
interface LifeDay {
  lifeDay: string;
  lifeDayStart: string;
  lifeDayEnd: string;
  dayResetTime: string;
  timezone: string;
}

interface Pulse {
  pulse: "Improving" | "Stable" | "Recovering" | "Drifting";
  explanation: string;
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

/**
 * Today against yesterday. Every delta is today minus yesterday, so negative
 * means worse.
 */
interface VsYesterday {
  habitsCompleted: {
    today: number;
    yesterday: number;
    delta: number;
  };
  xpEarned: {
    today: number;
    yesterday: number;
    delta: number;
  };
  studyMinutes: {
    today: number;
    yesterday: number;
    delta: number;
  };
  sleepScore: {
    today: number | null;
    yesterday: number | null;
    delta: number | null;
  };
  efficiency: {
    today: number;
    yesterday: number;
    delta: number;
  };
}
```

## Effect

`derived` — reads, but the services behind it roll the day over and refresh today's snapshot on the way through. That is bookkeeping the clock causes rather than something a caller chooses, and goals are re-checked afterwards because real rows may have moved.
