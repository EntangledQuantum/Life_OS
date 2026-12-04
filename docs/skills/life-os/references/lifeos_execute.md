# `lifeos_execute`

Generated from the tool tables in `apps/api/src/mcp/`. **Do not edit by hand** — run `pnpm --filter @life-os/api gen:tools-doc` and commit the result; a test fails if this file and those tables disagree.

This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.

---

Run a short JavaScript program that calls the other Life OS tools in a loop, to filter, join or chain work that would otherwise take a dozen round trips.

Use it when the work is a loop, a filter or a join: "dismiss every untimed review older than a month", "which habits have slipped while a goal stalled". One call does what twenty would.

Plain synchronous JavaScript — no `import`, no `require`, no `await`. `return` the value you want; only that comes back, truncated at `maxResultBytes` rather than refused. Callable inside: `lifeos_day`, `lifeos_do`, `lifeos_query`, `lifeos_apply`, and `call_tool(name, args)` under them. Nothing else exists — no network, no filesystem, no host object of any kind.

**Writes are off unless you ask.** Without `allowWrites: true` a call to `lifeos_do` or `lifeos_apply` is refused and the script stops, naming the tool.

**One visible step hides the operations inside it**, so every inner call comes back in `calls`. Read it, and say what actually happened rather than what you asked for.

Budgets are enforced, not advisory: `timeoutMs`, `memoryBytes`, `maxCalls`, `maxResultBytes`. Overrunning one ends the run and says which.

The program runs in QuickJS compiled to WebAssembly, on its own worker thread. That is a real boundary rather than a convention: the interpreter has no host APIs unless they are handed to it, and exactly one is — `__call`, behind `call_tool`. There is no network, no filesystem, no environment, no `process`, no `require`.

The four wrappers below look synchronous and are, from inside. Underneath, the VM suspends, the host runs the real tool, and the VM resumes with the answer — so a script reads like ordinary code and still gets to call out. `return` the value you want; only that comes back.

Every budget is enforced from outside as well as inside. A runaway loop is stopped by an interrupt the interpreter checks between operations; a script that stops answering — suspended mid-call, or wedged allocating — is recovered by killing the worker, which is why the worker exists. Either way the call comes back inside its `timeoutMs` with what had already happened in `calls`.

A returned value over `maxResultBytes` is truncated rather than refused, with `truncated: true` and a note saying how much was kept: an array keeps a prefix, a string is cut. A single inner call that answers with more than a megabyte is refused instead, with its size — `{entity: "export"}` is the whole database and is not something to pull through a 64 MiB heap.

What a script cannot do: call `lifeos_execute` (no recursion), call a retired tool name (it gets the same error a direct caller would, naming the replacement), or write without the caller having passed `allowWrites: true` on this call. The last one is checked on the host against an allowlist, so nothing the script sends can change it.

These are the four functions a script may call, and `call_tool` underneath them. Every interface they name is declared under **Type declarations** below, and reading it beats guessing a field name — which is the most common way a script fails.

```ts
/** What happened today, or on any past day: the schedule, tasks, habits, XP against target, streaks, study time, the improvement pulse, and today against yesterday — all in one call. */
declare function lifeos_day(args: {
  date?: string;
  sections?: ("summary" | "agenda" | "pulse" | "vsYesterday" | "habits" | "tasks" | "goals" | "dashboard")[];
}): {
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
};

/** Mark something done: complete or dismiss a task, tick off a habit, log study time, or record that a reminder fired. */
declare function lifeos_do(args: {
  action: "complete" | "dismiss" | "log_study" | "mark_notified";
  kind?: "task" | "habit";
  id?: string;
  name?: string;
  note?: string;
  title?: string;
  durationMinutes?: number;
  qualityFlag?: "normal" | "struggle" | "inspired" | "feynman" | "retrieval";
  linkedConceptSlug?: string;
}): {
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
};

/** Look something up: tasks, habits, goals, counters, webhooks, achievements, quests, study sessions, settings, backups — plus free-text history search, a week or a month at a time, the workload split, and a full export. */
declare function lifeos_query<E extends QueryEntity>(args: {
  entity: E;
  status?: "active" | "done" | "dismissed" | "missed";
  kind?: "task" | "study" | "review" | "reminder";
  scope?: "all" | "visible" | "current" | "due";
  includeArt?: boolean;
  query?: string;
  limit?: number;
  days?: number;
  to?: string;
  horizonDays?: number;
  key?: string;
  id?: string;
  pendingOnly?: boolean;
  forDate?: string;
  tool?: string;
}): {
  entity: E;
  result: QueryResult[E];
  count?: number;
  note?: string;
};

/** Create, change or delete anything: tasks, habits, goals, counters, webhook targets, achievements, quests, settings, XP rules, or a whole fresh-instance setup — as one batch that either all lands or none of it does. */
declare function lifeos_apply(args: {
  ops: {
    op: ApplyOp;
  }[];
  onError?: "rollback" | "skip";
  dryRun?: boolean;
}): {
  ok: boolean;
  applied: number;
  failed: number;
  dryRun: boolean;
  onError: "rollback" | "skip";
  results: OpResult[];
  error?: string;
  goalsAwaitingCelebration?: Celebration[];
};

type QueryEntity = keyof QueryResult;

interface QueryResult {
  tasks: Task[];
  habits: Habit[];
  goals: Goal[];
  properties: Property[];
  webhook_targets: WebhookTarget[];
  webhook_deliveries: WebhookDelivery[];
  achievements: Achievement[];
  quests: Quest[];
  study_sessions: StudySession[];
  settings: Settings;
  xp_model: XpModel;
  capabilities: Capabilities;
  backups: BackupFile[];
  workload: Workload;
  range: RangeSummary;
  history: HistoryHit[];
  export: unknown;
  reference: {
    tool?: string;
    path?: string;
    url?: string;
    markdown?: string;
    tools?: string[];
    paths?: string[];
    note?: string;
  };
}

type ApplyOp = "task.create" | "task.update" | "task.delete" | "task.bulk_dismiss" | "habit.create" | "habit.update" | "habit.delete" | "goal.create" | "goal.update" | "goal.delete" | "goal.evaluate" | "property.define" | "property.set" | "property.increment" | "property.delete" | "webhook.create" | "webhook.update" | "webhook.delete" | "webhook.test" | "achievement.create" | "quest.inject" | "settings.update" | "xp.update_rules" | "xp.rebalance" | "backup.now" | "setup.instance";

/** The only capability injected into the sandbox. Prefer the four typed wrappers above. */
declare function call_tool(name: string, args: Record<string, unknown>): unknown;
```

Example — tidy up a stale untimed backlog, writing only once:

```js
const w = lifeos_query({ entity: 'workload', horizonDays: 14 }).result;
const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
const stale = w.backlog.filter(t => t.kind === 'review' && t.createdAt < cutoff);
if (!stale.length) return { dismissed: 0 };
const r = lifeos_apply({ ops: stale.map(t => ({ op: 'task.update', id: t.id, status: 'dismissed' })) });
return { dismissed: r.applied, titles: stale.map(t => t.title) };
```

## Parameters

| Parameter | Type | Required | Notes |
| --- | --- | --- | --- |
| `code` | `string` | **yes** | The program. Plain synchronous JavaScript, no modules, no imports. Return the value you want back — only the return value comes out. |
| `allowWrites` | `boolean` | no | Let the script call lifeos_do and lifeos_apply. Default false: a read-only script is refused if it tries to write, naming the tool. |
| `timeoutMs` | `number` | no | Wall clock. Default 5000, max 30000. |
| `memoryBytes` | `number` | no | Heap ceiling. Default 67108864 (64 MiB), max 268435456. |
| `maxCalls` | `number` | no | How many call_tool calls the script may make. Default 50, max 500. |
| `maxResultBytes` | `number` | no | How large the returned value may be before it is truncated. Default 131072, max 1048576. |

## Returns

```ts
{
  ok: boolean;
  value?: unknown;
  truncated: boolean;
  calls: ToolCall[];
  logs?: string[];
  usage: {
    ms: number;
    calls: number;
    resultBytes: number;
  };
  budget: {
    timeoutMs: number;
    memoryBytes: number;
    maxCalls: number;
    maxResultBytes: number;
    allowWrites: boolean;
  };
  error?: string;
  goalsAwaitingCelebration?: Celebration[];
}
```

## Type declarations

Every interface named above — 26 of them, because a script can reach all four tools. Together with the signatures this is a self-contained declaration file: paste it in and the shapes are checked rather than guessed.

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

interface BackupFile {
  file: string;
  path: string;
  bytes: number;
  createdAt: string;
}

/** The closed sets this instance accepts. */
interface Capabilities {
  name: string;
  version: string;
  maxPinnedTasks: number;
  taskKinds: string[];
  activityTags: string[];
  repeatRules: string[];
  webhookEvents: string[];
  goalMetrics: string[];
  goalConditionOps: string[];
  goalWindows: string[];
  celebrationThemes: string[];
  notificationSounds: string[];
  scheduleRule: string;
  tools: string[];
  applyOps: string[];
  queryEntities: string[];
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

/** One free-text match; kind is task:<kind>, study or habit. */
interface HistoryHit {
  kind: string;
  title: string;
  at: string | null;
  status: string;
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

/**
 * An agent-defined counter that goal conditions read; uid is stable and never
 * reused.
 */
interface Property {
  uid: string;
  key: string;
  label: string;
  kind: "counter" | "number" | "text" | "json";
  value: number | null;
  textValue: string | null;
  unit: string | null;
  description: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Pulse {
  pulse: "Improving" | "Stable" | "Recovering" | "Drifting";
  explanation: string;
}

interface Quest {
  id: string;
  title: string;
  description: string | null;
  targetCount: number;
  progressCount: number;
  xpBonus: number;
  forDate: string | null;
  completedAt: string | null;
  createdAt: string;
}

/** Up to 90 days in one call. */
interface RangeSummary {
  from: string;
  to: string;
  days: number;
  story: string;
  totals: {
    xp: number;
    xpTarget: number;
    habitsCompleted: number;
    studyMinutes: number;
    tasksCompleted: number;
    tasksScheduled: number;
  };
  habitRates: {
    name: string;
    done: number;
    days: number;
    ratePct: number;
  }[];
  daily: {
    date: string;
    xp: number;
    efficiencyPct: number;
    habits: string;
  }[];
}

/** Every field is writable through lifeos_apply, op settings.update. */
interface Settings {
  gamificationEnabled: boolean;
  streaksEnabled: boolean;
  pointsEnabled: boolean;
  achievementsEnabled: boolean;
  questsEnabled: boolean;
  celebrationIntensity: "full" | "minimal" | "off";
  accentTheme: "nebula" | "quantum" | "terminal" | "ember";
  reducedMotion: boolean;
  notificationSound: string;
  doNotDisturb: boolean;
  quietHoursSilent: boolean;
  reminderLeadMinutes: number;
  plannedWake: string;
  plannedSleepStart: string;
  plannedSleepEnd: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  dayResetTime: string;
  timezone: string;
  storageMode: "local" | "supabase";
  supabaseUrl: string | null;
  supabaseKeySet: boolean;
  agentWebhookUrl: string | null;
  agentWebhookSecretSet: boolean;
  backupsEnabled: boolean;
  backupIntervalHours: number;
  backupKeep: number;
  lastBackupAt: string | null;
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

/** One inner call_tool, logged because a script hides the steps inside it. */
interface ToolCall {
  seq: number;
  name: string;
  args: unknown;
  ok: boolean;
  ms: number;
  bytes: number;
  error?: string;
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

/** One delivery attempt. */
interface WebhookDelivery {
  id: string;
  targetId: string;
  event: string;
  attempt: number;
  status: "pending" | "delivered" | "failed";
  responseStatus: number | null;
  error: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

/** The secret is never returned, only whether one is set. */
interface WebhookTarget {
  id: string;
  name: string;
  preset: "hermes" | "openclaw" | "generic";
  url: string;
  secretSet: boolean;
  events: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** backlog has no time on it at all: inventory, not a plan for today. */
interface Workload {
  lifeDay: LifeDay;
  due: Task[];
  upcoming: Task[];
  missed: Task[];
  backlog: Task[];
  hidden: Task[];
  counts: {
    due: number;
    upcoming: number;
    missed: number;
    backlog: number;
    hidden: number;
  };
  story: string;
}

/** This instance's live XP numbers; the model itself is in the skill. */
interface XpModel {
  dailyXpTarget: number;
  growthStyle: "sprout" | "orb";
  baseMultipliers: unknown;
  activeHabitCount: number;
  totalWeight: number;
  shares: {
    id: string;
    name: string;
    xpWeight: number;
    baseXp: number;
    extraXp: number;
  }[];
}
```

## Effect

`write` — changes data. Goals are re-evaluated once when the call finishes, and anything newly met comes back in `goalsAwaitingCelebration`.
