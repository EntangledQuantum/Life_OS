# `lifeos_query`

Generated from the tool tables in `apps/api/src/mcp/`. **Do not edit by hand** — run `pnpm --filter @life-os/api gen:tools-doc` and commit the result; a test fails if this file and those tables disagree.

This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.

---

Look something up: tasks, habits, goals, counters, webhooks, achievements, quests, study sessions, settings, backups — plus free-text history search, a week or a month at a time, the workload split, and a full export.

Pick an `entity`; the filters that do not apply to it are ignored.

`tasks` defaults to `scope: "all"`, which includes tasks hidden behind a future `showAt` — leaving those out is what made created tasks look like they had vanished. In `workload`, `backlog` has **no time on it at all**: inventory, not a plan.

Pictures are left out unless you pass `includeArt: true`; each one can be hundreds of kilobytes of data URI.

One structured read for everything `lifeos_day` does not cover.

`tasks` defaults to `scope: "all"`, which includes tasks hidden behind a future `showAt` — those are stored and correct but no client shows them yet, and leaving them out is what made created tasks look like they had vanished. `visible` is what a client is showing now; `current` is what is on the user's plate inside the reminder window; `due` is what should ping and has not.

`workload` is the one to use when deciding what to tell the user to do: `due` is now, `upcoming` is still ahead, `missed` went past, `backlog` has **no time on it at all** — inventory, not a plan — and `hidden` is behind a `showAt`. An untimed catalogue read as a day's workload is how 'today' grows to seventeen things that are not due.

Pictures are left out by default. `imageData`, `iconImageData`, `backgroundImageData` and `svg` can each be hundreds of kilobytes of data URI, and a list of twenty tasks carrying them is a reply no model can hold. Pass `includeArt: true` when you actually need them.

## Parameters

| Parameter | Type | Required | Notes |
| --- | --- | --- | --- |
| `entity` | `"tasks" \| "habits" \| "goals" \| "properties" \| "webhook_targets" \| "webhook_deliveries" \| "achievements" \| "quests" \| "study_sessions" \| "settings" \| "xp_model" \| "capabilities" \| "backups" \| "workload" \| "range" \| "history" \| "export" \| "reference"` | **yes** | What to read. `range` wants days/to, `history` wants query, `export` dumps every table, `reference` returns one tool's full reference page (pass `tool`). |
| `status` | `"active" \| "done" \| "dismissed" \| "missed"` | no | tasks: filter by status. |
| `kind` | `"task" \| "study" \| "review" \| "reminder"` | no | tasks: filter by kind. |
| `scope` | `"all" \| "visible" \| "current" \| "due"` | no | tasks: all (default, includes not-yet-shown) \| visible \| current \| due. |
| `includeArt` | `boolean` | no | Include the data-URI picture fields and svg. Default false — they are large. |
| `query` | `string` | no | history: what to look for, across task, study and habit text. |
| `limit` | `number` | no | history (25), webhook_deliveries (50), study_sessions (50). |
| `days` | `number` | no | range: how many days back. Default 7, max 90. |
| `to` | `string` | no | range: the last day, YYYY-MM-DD. Defaults to today. |
| `horizonDays` | `number` | no | workload: how far ahead `upcoming` reaches. Default 7. |
| `key` | `string` | no | properties: return just this one. |
| `id` | `string` | no | tasks, habits, goals, webhook_targets: return just this one. |
| `pendingOnly` | `boolean` | no | goals: only those whose condition is met but whose celebration the user has not watched. |
| `forDate` | `string` | no | quests: which day's quests. Defaults to today. |
| `tool` | `string` | no | reference: which tool's page to return. Omit to list the pages. |

## Returns

```ts
{
  entity: "tasks" | "habits" | "goals" | "properties" | "webhook_targets" | "webhook_deliveries" | "achievements" | "quests" | "study_sessions" | "settings" | "xp_model" | "capabilities" | "backups" | "workload" | "range" | "history" | "export" | "reference";
  result: unknown;
  count?: number;
  note?: string;
}
```

## Type declarations

The 19 interfaces named in the return shape above: `Achievement`, `BackupFile`, `Capabilities`, `Goal`, `GoalTier`, `Habit`, `HistoryHit`, `LifeDay`, `Property`, `Quest`, `RangeSummary`, `Settings`, `StudySession`, `Task`, `Visibility`, `WebhookDelivery`, `WebhookTarget`, `Workload`, `XpModel`. Generated from the same table as the `outputSchema`, so a field here is a field the tool actually sends.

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

/** Why a task is or is not in the lists. */
interface Visibility {
  state: "visible" | "hidden_until_show_at" | "not_active";
  visibleFrom: string | null;
  visibleInMinutes: number | null;
  note: string;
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

`read` — touches nothing. Goals are not re-evaluated afterwards, because nothing can have changed.
