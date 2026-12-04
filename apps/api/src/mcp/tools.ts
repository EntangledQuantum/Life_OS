/**
 * The five tools, and the vocabularies behind them.
 *
 * There were fifty-six. They were CRUD across six nouns plus about twenty
 * different windows onto the same day, and the definitions alone cost roughly
 * eight thousand tokens before a client had said a word. None of them carried
 * an `outputSchema`, so a model had to infer every key name from prose.
 *
 * Nothing was dropped. Every one of the fifty-six operations is still
 * reachable — `retired.ts` maps each old name to the call that replaces it —
 * but the surface a client pays for is now one read of a day, one frequent
 * mutation, one structured read, one atomic batch of writes, and one
 * code-execution path. The twenty windows onto a day became one call with
 * sections; the CRUD became operations inside a batch, where it costs tokens
 * only when it is used.
 *
 * **Order here is the order in `tools/list`, and it must stay stable.** The
 * list is cacheable (`ttlMs`/`cacheScope` in `server.ts`) and clients key
 * prompt caches on the exact bytes, so reordering this array is a cache flush
 * for every connected agent.
 */
import {
  ACTIVITIES,
  CELEBRATION_THEMES,
  COMPARE_OPS,
  GOAL_METRICS,
  GOAL_WINDOWS,
  NOTIFICATION_SOUND_IDS,
  REPEAT_RULES,
  TASK_KINDS,
  WEBHOOK_EVENTS,
} from "@life-os/shared";
import {
  SHAPES,
  collectShapes,
  outputSchema,
  shapeToTypeScript,
  specToJsonSchema,
  specToTypeScript,
  splitKey,
  type Spec,
} from "./shapes.js";

/* ------------------------------------------------------------ input fields */

/**
 * One input field: the type in the `shapes.ts` grammar, the sentence that
 * explains it, and whether it is required.
 *
 * Inputs need prose that outputs do not — a description, a default, the
 * reason a parameter exists — so they get their own little table rather than
 * being squeezed into `Spec`. Both the JSON Schema a client validates against
 * and the TypeScript the sandbox stub declares come out of this one place, so
 * an argument cannot be renamed in one and not the other.
 */
export interface InField {
  t: Spec;
  d?: string;
  req?: true;
}

export type InFields = Record<string, InField>;

export function inputSchema(fields: InFields): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [name, field] of Object.entries(fields)) {
    properties[name] = {
      ...specToJsonSchema(field.t),
      ...(field.d ? { description: field.d } : {}),
    };
    if (field.req) required.push(name);
  }
  return {
    type: "object" as const,
    properties,
    ...(required.length ? { required } : {}),
  };
}

/** The same fields as a TypeScript object type, for the sandbox stub. */
export function inputTypeScript(fields: InFields): string {
  const lines = Object.entries(fields).map(
    ([name, field]) =>
      `  ${name}${field.req ? "" : "?"}: ${specToTypeScript(field.t, "  ")};`,
  );
  return `{\n${lines.join("\n")}\n}`;
}

/* ------------------------------------------------------------ vocabularies */

/** Sections of a day. `dashboard` is the whole front-page payload. */
export const DAY_SECTIONS = [
  "summary",
  "agenda",
  "pulse",
  "vsYesterday",
  "habits",
  "tasks",
  "goals",
  "dashboard",
] as const;
export type DaySection = (typeof DAY_SECTIONS)[number];

/** What you get without asking: the day, as a person would describe it. */
export const DEFAULT_DAY_SECTIONS: DaySection[] = [
  "summary",
  "agenda",
  "pulse",
  "vsYesterday",
  "habits",
  "tasks",
];

export const DO_ACTIONS = [
  "complete",
  "dismiss",
  "log_study",
  "mark_notified",
] as const;
export type DoAction = (typeof DO_ACTIONS)[number];

export const QUERY_ENTITIES = [
  "tasks",
  "habits",
  "goals",
  "properties",
  "webhook_targets",
  "webhook_deliveries",
  "achievements",
  "quests",
  "study_sessions",
  "settings",
  "xp_model",
  "capabilities",
  "backups",
  "workload",
  "range",
  "history",
  "export",
  "reference",
] as const;
export type QueryEntity = (typeof QUERY_ENTITIES)[number];

/** Each entity's return shape, in the `shapes.ts` grammar. */
export const QUERY_RETURNS: Record<QueryEntity, Spec> = {
  tasks: "Task[]",
  habits: "Habit[]",
  goals: "Goal[]",
  properties: "Property[]",
  webhook_targets: "WebhookTarget[]",
  webhook_deliveries: "WebhookDelivery[]",
  achievements: "Achievement[]",
  quests: "Quest[]",
  study_sessions: "StudySession[]",
  settings: "Settings",
  xp_model: "XpModel",
  capabilities: "Capabilities",
  backups: "BackupFile[]",
  workload: "Workload",
  range: "RangeSummary",
  history: "HistoryHit[]",
  export: "json",
  reference: {
    o: {
      "tool?": "string",
      "path?": "string",
      "url?": "string",
      "markdown?": "string",
      "tools?": "string[]",
      "paths?": "string[]",
      "note?": "string",
    },
  },
};

export const APPLY_OPS = [
  "task.create",
  "task.update",
  "task.delete",
  "task.bulk_dismiss",
  "habit.create",
  "habit.update",
  "habit.delete",
  "goal.create",
  "goal.update",
  "goal.delete",
  "goal.evaluate",
  "property.define",
  "property.set",
  "property.increment",
  "property.delete",
  "webhook.create",
  "webhook.update",
  "webhook.delete",
  "webhook.test",
  "achievement.create",
  "quest.inject",
  "settings.update",
  "xp.update_rules",
  "xp.rebalance",
  "backup.now",
  "setup.instance",
] as const;
export type ApplyOp = (typeof APPLY_OPS)[number];

/**
 * What each operation takes, one line each.
 *
 * A crib, not a reference. The full field list for a task, a habit, a goal
 * ladder or a card's art lives in the Life OS skill, where it costs nothing
 * until it is read — the old tool table spelled the art fields out four times
 * and that duplication was most of the eight thousand tokens.
 */
export const OP_FIELDS: Record<ApplyOp, string> = {
  "task.create":
    "`title`, plus any writable Task field. Ordering rule: showAt <= remindAt < eventAt. `repeatRule` daily|weekly|spaced needs an eventAt and makes Life OS schedule the next occurrence itself.",
  "task.update": "`id`, plus any task.create field, plus `status` and `progress`.",
  "task.delete": "`id`. Prefer `status: \"dismissed\"` — deleting loses the record.",
  "task.bulk_dismiss":
    "status, kind, createdBefore, untimedOnly, titleContains, confirm. Dry run unless confirm is true.",
  "habit.create":
    "`name`, plus any writable Habit field. `scheduledTime` (HH:mm) puts it on the timeline every day from this one row — do not also create a task for it.",
  "habit.update":
    "`id`, plus any habit.create field, plus `active`. A null scheduledTime takes it off the timeline. This is also how you set the theme.",
  "habit.delete": "`id`. Soft delete.",
  "goal.create":
    "`title`, plus any writable Goal field: condition, autoCheck, whyItMatters, targetDate, art, and `tiers` (at most 5, bottom rung first — each rung a complete GoalTier of its own).",
  "goal.update": "`id`, plus any goal.create field, plus `status`. Sending `tiers` replaces the ladder.",
  "goal.delete": "`id`.",
  "goal.evaluate": "Nothing. Forces a re-check now and returns every goal's progress and condition trace.",
  "property.define": "`key` (lower_snake_case) and `label`, plus kind, value, textValue, unit, description.",
  "property.set": "`key`, plus value, textValue, label, unit, description.",
  "property.increment": "`key`, and `by` (default 1). Defines the property on first use.",
  "property.delete": "`key`.",
  "webhook.create":
    "`name` and `url`, plus preset (hermes signs an HMAC and needs a secret; openclaw sends a bearer token; generic sends X-LifeOS-Secret), secret, events (omit for everything).",
  "webhook.update": "`id`, plus any webhook.create field, plus `active`.",
  "webhook.delete": "`id`.",
  "webhook.test": "`id`. Sends a throwaway event, after the batch commits — it leaves the machine.",
  "achievement.create": "`key`, `title`, `description`, plus emoji and xpBonus.",
  "quest.inject": "`title`, plus description, targetCount, xpBonus, forDate.",
  "settings.update": "Any Settings field. You do not need to ask before tuning these.",
  "xp.update_rules":
    "dailyXpTarget (the fixed daily pool), growthStyle (sprout|orb), baseMultipliers. Changing the target rebalances every habit's baseXp. There are no levels.",
  "xp.rebalance": "Nothing. Re-slices dailyXpTarget across active habits by xpWeight.",
  "backup.now": "Nothing. Snapshots the database and prunes old snapshots, after the batch commits.",
  "setup.instance":
    "replaceHabits, habits, dailyXpTarget, growthStyle, settings, agentName, agentSetupCard. For a fresh clone.",
};

/* ----------------------------------------------------------------- effects */

/**
 * What a tool does to the database, which decides two separate things: whether
 * goals need re-checking afterwards, and whether a sandboxed script may call
 * it without the caller opting in to writes.
 *
 * `derived` is the honest middle. `lifeos_day` reads, but the services behind
 * it refresh today's snapshot row on the way through — `getPulse` and
 * `getVsYesterday` both call `refreshTodaySnapshot`, and the `dashboard`
 * section additionally runs `rolloverPastDays`, which marks expired tasks
 * `missed` and spawns the next occurrence of anything repeating. That is
 * bookkeeping the clock causes, not something a caller chooses: the phone
 * triggers the identical work every time it polls. So a read-only script may
 * do it, and goals are still re-checked afterwards — which the old
 * `READ_ONLY_TOOLS` set got wrong, because it listed those three tools as pure
 * reads and so skipped the re-check after a rollover had changed real rows.
 */
export type Effect = "read" | "derived" | "write";

/* ------------------------------------------------------------------- tools */

export interface ToolSpec {
  name: string;
  /** The first line of the description — what tool discovery greps. */
  summary: string;
  /**
   * The long prose: everything a caller might want to know about this tool.
   * It goes to the reference file, not to `tools/list` — see `ESSENTIALS` for
   * the part that stays in the description, and `reference.ts` for why.
   */
  detail: string;
  effect: Effect;
  input: InFields;
  output: Record<string, Spec>;
}

const CELEBRATIONS: Spec = "Celebration[]";

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "lifeos_day",
    summary:
      "What happened today, or on any past day: the schedule, tasks, habits, XP against target, streaks, study time, the improvement pulse, and today against yesterday — all in one call.",
    detail: [
      "This is the call to reach for whenever you need to know how the user is doing or want to talk to them about their day. `story` is a line you can quote; everything else is the evidence behind it.",
      "",
      "The life-day is the rule agents get wrong most often. It is not a timezone offset: it is the hour the user considers the day to turn over, which for someone who works at night may be any hour at all. Everything in the reply is counted against it — XP, streaks, what `today` means — so a task completed at 02:00 lands on the day before, exactly as the user would describe it.",
      "",
      "`sections` is how to keep the reply small. `goals` adds the goal list with live progress and condition traces. `dashboard` is the entire front-page payload — every habit, goal, quest, achievement, timeline block and series the user's own screen renders — and it is the one section that comes back verbatim, pictures and all, because the point of it is to be exactly what the user is looking at.",
      "",
      "`pulse`, `vsYesterday` and `dashboard` only mean anything about today. Ask for them on a past `date` and they are left out with `note` saying why, rather than being computed against the wrong day.",
      "",
      "A past day is answered from its stored summary row, so it stays available after the day itself has rolled over. `story` is generated from that evidence and is meant to be quotable to the user as it stands.",
    ].join("\n"),
    effect: "derived",
    input: {
      date: {
        t: "string",
        d: "YYYY-MM-DD. Defaults to today — the life-day, which rolls at dayResetTime.",
      },
      sections: {
        t: { e: DAY_SECTIONS, list: true },
        d: `Which parts to return. Default ${DEFAULT_DAY_SECTIONS.join(", ")}.`,
      },
    },
    output: {
      date: "string",
      lifeDay: "LifeDay",
      "story?": "string",
      "summary?": "DaySummary",
      "agenda?": "AgendaItem[]",
      "anytime?": "AgendaItem[]",
      "counts?": {
        o: {
          total: "integer",
          done: "integer",
          timed: "integer",
          anytime: "integer",
        },
      },
      "pulse?": "Pulse",
      "vsYesterday?": "VsYesterday",
      "habits?": "Habit[]",
      "tasks?": {
        o: { current: "Task[]", dueReminders: "Task[]", open: "Task[]" },
      },
      "goals?": "Goal[]",
      "dashboard?": "json",
      "note?": "string",
      "goalsAwaitingCelebration?": CELEBRATIONS,
    },
  },

  {
    name: "lifeos_do",
    summary:
      "Mark something done: complete or dismiss a task, tick off a habit, log study time, or record that a reminder fired.",
    detail: [
      "The handful of mutations that happen many times a day, kept as their own visible call rather than buried in a batch or a script — these are the ones the user should be able to see you make.",
      "",
      "Name resolution refuses to guess, and that is deliberate: completing the wrong task spends the user's XP on it and tells them they did something they did not do. An exact title match wins; otherwise a single case-insensitive substring match is accepted; two matches is an error that lists both and asks you to choose.",
      "",
      "Completing awards XP, may unlock achievements, fires any webhook subscribed to the event, and spawns the next occurrence if the task repeats — all in the one call, and all reported in the reply (`xpAwarded`, `totalXp`, `unlockedAchievements`, `nextOccurrence`).",
      "",
      "Dismissing keeps the record: the row stays in history with `status: \"dismissed\"` rather than being deleted. On a repeating task it ends the series, because dismissing is the user reaching for the one clearing gesture every client offers and saying \"stop showing me this\" — a plain miss, by contrast, carries the chain on to the next occurrence.",
      "",
      "`log_study` takes a `qualityFlag`: `normal`, `struggle`, `inspired`, `feynman` or `retrieval`. They are XP multipliers, and they are also the only record of how the session went, so pick the honest one.",
      "",
      "`mark_notified` stamps `notifiedAt` so a reminder is not delivered twice. It is for the client that actually showed the notification.",
    ].join("\n"),
    effect: "write",
    input: {
      action: {
        t: { e: DO_ACTIONS },
        d: "complete — a task or a habit. dismiss — a task, without doing it. log_study — record a study session. mark_notified — a task's reminder has fired.",
        req: true,
      },
      kind: {
        t: { e: ["task", "habit"] },
        d: "What `id` or `name` refers to. Required for complete; defaults to task for dismiss and mark_notified.",
      },
      id: { t: "string", d: "The task or habit id. Give this or `name`." },
      name: {
        t: "string",
        d: "The task title or habit name instead of an id. Exact match first, then a unique substring.",
      },
      note: { t: "string", d: "Recorded against the completion." },
      title: { t: "string", d: "log_study: what was studied. Required for log_study." },
      durationMinutes: { t: "number", d: "log_study: how long it took." },
      qualityFlag: {
        t: {
          e: ["normal", "struggle", "inspired", "feynman", "retrieval"],
        },
        d: "log_study: inspired, feynman and retrieval pay a multiplier and escalate as special-event candidates.",
      },
      linkedConceptSlug: { t: "string", d: "log_study: what it was about." },
    },
    output: {
      ok: "boolean",
      action: { e: DO_ACTIONS },
      kind: "string",
      id: "string",
      title: "string",
      "xpAwarded?": "number",
      "totalXp?": "number",
      "currentStreak?": "integer",
      "streakRecovered?": "boolean",
      "task?": "Task",
      "habit?": "Habit",
      "study?": "StudySession",
      "nextOccurrence?": "Task|null",
      "unlockedAchievements?": "Achievement[]",
      "goalsAwaitingCelebration?": CELEBRATIONS,
    },
  },

  {
    name: "lifeos_query",
    summary:
      "Look something up: tasks, habits, goals, counters, webhooks, achievements, quests, study sessions, settings, backups — plus free-text history search, a week or a month at a time, the workload split, and a full export.",
    detail: [
      "One structured read for everything `lifeos_day` does not cover.",
      "",
      "`tasks` defaults to `scope: \"all\"`, which includes tasks hidden behind a future `showAt` — those are stored and correct but no client shows them yet, and leaving them out is what made created tasks look like they had vanished. `visible` is what a client is showing now; `current` is what is on the user's plate inside the reminder window; `due` is what should ping and has not.",
      "",
      "`workload` is the one to use when deciding what to tell the user to do: `due` is now, `upcoming` is still ahead, `missed` went past, `backlog` has **no time on it at all** — inventory, not a plan — and `hidden` is behind a `showAt`. An untimed catalogue read as a day's workload is how 'today' grows to seventeen things that are not due.",
      "",
      "Pictures are left out by default. `imageData`, `iconImageData`, `backgroundImageData` and `svg` can each be hundreds of kilobytes of data URI, and a list of twenty tasks carrying them is a reply no model can hold. Pass `includeArt: true` when you actually need them.",
    ].join("\n"),
    effect: "read",
    input: {
      entity: {
        t: { e: QUERY_ENTITIES },
        d: "What to read. `range` wants days/to, `history` wants query, `export` dumps every table, `reference` returns one tool's full reference page (pass `tool`).",
        req: true,
      },
      status: {
        t: { e: ["active", "done", "dismissed", "missed"] },
        d: "tasks: filter by status.",
      },
      kind: { t: { e: TASK_KINDS }, d: "tasks: filter by kind." },
      scope: {
        t: { e: ["all", "visible", "current", "due"] },
        d: "tasks: all (default, includes not-yet-shown) | visible | current | due.",
      },
      includeArt: {
        t: "boolean",
        d: "Include the data-URI picture fields and svg. Default false — they are large.",
      },
      query: { t: "string", d: "history: what to look for, across task, study and habit text." },
      limit: { t: "integer", d: "history (25), webhook_deliveries (50), study_sessions (50)." },
      days: { t: "integer", d: "range: how many days back. Default 7, max 90." },
      to: { t: "string", d: "range: the last day, YYYY-MM-DD. Defaults to today." },
      horizonDays: { t: "integer", d: "workload: how far ahead `upcoming` reaches. Default 7." },
      key: { t: "string", d: "properties: return just this one." },
      id: { t: "string", d: "tasks, habits, goals, webhook_targets: return just this one." },
      pendingOnly: {
        t: "boolean",
        d: "goals: only those whose condition is met but whose celebration the user has not watched.",
      },
      forDate: { t: "string", d: "quests: which day's quests. Defaults to today." },
      tool: {
        t: "string",
        d: "reference: which tool's page to return. Omit to list the pages.",
      },
    },
    output: {
      entity: { e: QUERY_ENTITIES },
      /*
       * `json` rather than a union of the seventeen shapes. The stub below
       * narrows it properly with a mapped type, which a JSON Schema cannot
       * express without an `oneOf` listing every entity twice — and the stub
       * is what the model actually reads.
       */
      result: "json",
      "count?": "integer",
      "note?": "string",
    },
  },

  {
    name: "lifeos_apply",
    summary:
      "Create, change or delete anything: tasks, habits, goals, counters, webhook targets, achievements, quests, settings, XP rules, or a whole fresh-instance setup — as one batch that either all lands or none of it does.",
    detail: [
      "Every write that is not an everyday completion. Send one operation or thirty; this is how you schedule a week, define a goal ladder and the counter it reads in a single call, or reshape an instance.",
      "",
      "How the atomicity is done, since it decides what a failure leaves behind: every operation is validated before any of them is written, and the writes then run inside one SQLite transaction. A refusal in the first phase writes nothing because nothing has been written yet; a failure in the second rolls the transaction back and says which operation it was. `results` reports one entry per operation, in the order they were sent, each with its index.",
      "",
      "`onError: \"skip\"` trades that for progress: each operation gets its own savepoint, the good ones land, and the rejections come back in `results` with their index. It is what to use for an import where one bad row should not discard thirty good ones.",
      "",
      "Two operations run *after* the transaction commits, because they cannot run inside one: `backup.now` is a `VACUUM INTO` on a second connection, and `webhook.test` leaves the machine. Both appear in `results` as normal.",
      "",
      "`dryRun: true` validates and reports what would happen without writing. `task.bulk_dismiss` is its own dry run as well, and changes nothing until you pass `confirm: true` inside the operation — take a backup first with `backup.now`.",
      "",
      "Fields per operation:",
      ...APPLY_OPS.map((op) => `- \`${op}\` — ${OP_FIELDS[op]}`),
    ].join("\n"),
    effect: "write",
    input: {
      ops: {
        t: {
          o: {
            op: { e: APPLY_OPS },
          },
          list: true,
        },
        d: "The operations, in order. Each is `{op: \"<name>\", ...fields}` — see the field list above.",
        req: true,
      },
      onError: {
        t: { e: ["rollback", "skip"] },
        d: "rollback (default) — one failure refuses the whole batch. skip — apply what works and report the rest.",
      },
      dryRun: {
        t: "boolean",
        d: "Validate and report without writing anything.",
      },
    },
    output: {
      ok: "boolean",
      applied: "integer",
      failed: "integer",
      dryRun: "boolean",
      onError: { e: ["rollback", "skip"] },
      results: "OpResult[]",
      "error?": "string",
      "goalsAwaitingCelebration?": CELEBRATIONS,
    },
  },

  {
    name: "lifeos_execute",
    summary:
      "Run a short JavaScript program that calls the other Life OS tools in a loop, to filter, join or chain work that would otherwise take a dozen round trips.",
    detail: "", // Built in `describeExecute`, which needs the stub.
    effect: "write",
    input: {
      code: {
        t: "string",
        d: "The program. Plain synchronous JavaScript, no modules, no imports. Return the value you want back — only the return value comes out.",
        req: true,
      },
      allowWrites: {
        t: "boolean",
        d: "Let the script call lifeos_do and lifeos_apply. Default false: a read-only script is refused if it tries to write, naming the tool.",
      },
      timeoutMs: { t: "integer", d: "Wall clock. Default 5000, max 30000." },
      memoryBytes: { t: "integer", d: "Heap ceiling. Default 67108864 (64 MiB), max 268435456." },
      maxCalls: { t: "integer", d: "How many call_tool calls the script may make. Default 50, max 500." },
      maxResultBytes: {
        t: "integer",
        d: "How large the returned value may be before it is truncated. Default 131072, max 1048576.",
      },
    },
    output: {
      ok: "boolean",
      "value?": "json",
      truncated: "boolean",
      calls: "ToolCall[]",
      "logs?": "string[]",
      usage: { o: { ms: "number", calls: "integer", resultBytes: "integer" } },
      budget: {
        o: {
          timeoutMs: "integer",
          memoryBytes: "integer",
          maxCalls: "integer",
          maxResultBytes: "integer",
          allowWrites: "boolean",
        },
      },
      "error?": "string",
      "goalsAwaitingCelebration?": CELEBRATIONS,
    },
  },
];

/* -------------------------------------------------------------- the stub */

/**
 * The TypeScript declaration of what a sandboxed script may call.
 *
 * Generated from the same tables as the schemas, which is the point: a return
 * shape that drifts from the code is worse than no declaration, because the
 * model trusts it. The `QueryResult` map is why `lifeos_query` can have
 * seventeen different precise return types behind one function.
 */
export interface StubParts {
  /** The four signatures and the type aliases they are written in terms of. */
  signatures: string;
  /** The interfaces those signatures return. */
  declarations: string;
  /** The interface names, for a caller that wants to know what it just got. */
  declares: string[];
}

/**
 * The stub, in its two halves.
 *
 * One generator, two consumers, and that is the point. The signatures are
 * small and go inline in `lifeos_execute`'s description, because an agent
 * cannot call what it has not been told exists. The twenty-six interfaces are
 * three quarters of the bytes and are fetched on demand from
 * `lifeos_query {entity:"stub"}` — paid by the caller that is about to write a
 * script, not by every client on every cold prompt.
 *
 * Splitting *delivery* must not split the source. Both halves come from this
 * one pass over the same tables the schemas come from: the last time a return
 * shape was written down twice, the two copies disagreed and the declaration
 * was the one that lied.
 */
/**
 * Every shape one tool reaches, for that tool's own reference page.
 *
 * `lifeos_do` returns six interfaces and its page declares six; the shared
 * page of all twenty-five was the unconditional cost in miniature. Transitive,
 * because a `Goal` carries `GoalTier[]` and a page that named one without the
 * other would be no better than prose.
 */
export function collectToolShapes(spec: ToolSpec): Set<string> {
  const names = new Set<string>();
  for (const field of Object.values(spec.input)) collectShapes(field.t, names);
  for (const out of Object.values(spec.output)) collectShapes(out, names);
  if (spec.name === "lifeos_query") {
    // Its return type is a map over seventeen entities, so the shapes are in
    // the table rather than in the output spec.
    for (const ret of Object.values(QUERY_RETURNS)) collectShapes(ret, names);
  }
  return names;
}

export function buildStubParts(): StubParts {
  const shapeNames = new Set<string>();
  const collect = (spec: Spec) => collectShapes(spec, shapeNames);
  const parts: string[] = [];

  // Functions first: it is what the reader is here for, and the interfaces
  // underneath are reference material.
  for (const tool of TOOL_SPECS) {
    if (tool.name === "lifeos_execute") continue; // No recursion into the sandbox.
    const args = inputTypeScript(tool.input);
    for (const field of Object.values(tool.input)) collect(field.t);
    for (const spec of Object.values(tool.output)) collect(spec);

    if (tool.name === "lifeos_query") {
      for (const spec of Object.values(QUERY_RETURNS)) collect(spec);
      /*
       * The generic is what lets one function have seventeen precise return
       * types; `entity: E` replaces the literal union the input table gives,
       * on the way in and again on the way out. Both the envelope and the
       * payload are generated — the rows are under `result`, and a declaration
       * that returned the rows themselves would be a lie the model trusts.
       */
      const generic = args.replace(/entity: [^;]+;/, "entity: E;");
      const ret = objectTypeScript(tool.output)
        .replace(/entity: [^;]+;/, "entity: E;")
        .replace(/result: unknown;/, "result: QueryResult[E];");
      parts.push(
        `/** ${tool.summary} */\ndeclare function lifeos_query<E extends QueryEntity>(args: ${generic}): ${ret};`,
      );
      continue;
    }

    /*
     * The twenty-six operation names are a long union, and they are already
     * written out in this tool's `inputSchema` and again in its description's
     * field crib. One alias here instead of a third copy inline.
     */
    const ret = objectTypeScript(tool.output);
    const signature =
      tool.name === "lifeos_apply"
        ? args.replace(/op: "task\.create"[^;]*;/, "op: ApplyOp;")
        : args;
    parts.push(
      `/** ${tool.summary} */\ndeclare function ${tool.name}(args: ${signature}): ${ret};`,
    );
  }

  // Derived rather than repeated: the seventeen entity names are written once,
  // as the keys of the map that gives each one its shape.
  parts.push(`type QueryEntity = keyof QueryResult;`);
  parts.push(
    `interface QueryResult {\n${QUERY_ENTITIES.map(
      (e) => `  ${e}: ${specToTypeScript(QUERY_RETURNS[e], "  ")};`,
    ).join("\n")}\n}`,
  );
  parts.push(
    `type ApplyOp = ${APPLY_OPS.map((o) => JSON.stringify(o)).join(" | ")};`,
  );

  /*
   * `QueryEntity`, `QueryResult` and `ApplyOp` stay with the signatures even
   * though they are types rather than functions: without them the signatures
   * do not say which seventeen entities and which twenty-six operations exist,
   * which is most of what a caller needs to write the first line. They name
   * interfaces that arrive with the declarations.
   */
  const signatures = parts.join("\n\n");

  // A stable order, so the bytes do not move between builds.
  const declares = [...shapeNames].filter((name) => SHAPES[name]).sort();
  const declarations = declares
    .map((name) => shapeToTypeScript(name, SHAPES[name]!))
    .join("\n\n");

  return { signatures, declarations, declares };
}

/**
 * Both halves as one document, which is what `lifeos_query {entity:"stub"}`
 * hands back: self-contained, and it compiles on its own.
 */
export function buildStub(): string {
  const { signatures, declarations } = buildStubParts();
  return `${signatures}\n\n${declarations}`;
}

export function objectTypeScript(fields: Record<string, Spec>): string {
  const lines = Object.entries(fields).map(([key, spec]) => {
    const { name, optional } = splitKey(key);
    return `  ${name}${optional ? "?" : ""}: ${specToTypeScript(spec, "  ")};`;
  });
  return `{\n${lines.join("\n")}\n}`;
}

/* ------------------------------------------------- lifeos_execute's prose */

/**
 * `lifeos_execute`'s long prose, for the reference file.
 *
 * A function rather than a literal in `TOOL_SPECS` because it embeds the
 * generated signatures, and the generator reads `TOOL_SPECS` — a literal would
 * be evaluating the table while the table is still being built.
 */
export function executeDetail(): string {
  return [
    "The program runs in QuickJS compiled to WebAssembly, on its own worker thread. That is a real boundary rather than a convention: the interpreter has no host APIs unless they are handed to it, and exactly one is — `__call`, behind `call_tool`. There is no network, no filesystem, no environment, no `process`, no `require`.",
    "",
    "The four wrappers below look synchronous and are, from inside. Underneath, the VM suspends, the host runs the real tool, and the VM resumes with the answer — so a script reads like ordinary code and still gets to call out. `return` the value you want; only that comes back.",
    "",
    "Every budget is enforced from outside as well as inside. A runaway loop is stopped by an interrupt the interpreter checks between operations; a script that stops answering — suspended mid-call, or wedged allocating — is recovered by killing the worker, which is why the worker exists. Either way the call comes back inside its `timeoutMs` with what had already happened in `calls`.",
    "",
    "A returned value over `maxResultBytes` is truncated rather than refused, with `truncated: true` and a note saying how much was kept: an array keeps a prefix, a string is cut. A single inner call that answers with more than a megabyte is refused instead, with its size — `{entity: \"export\"}` is the whole database and is not something to pull through a 64 MiB heap.",
    "",
    "What a script cannot do: call `lifeos_execute` (no recursion), call a retired tool name (it gets the same error a direct caller would, naming the replacement), or write without the caller having passed `allowWrites: true` on this call. The last one is checked on the host against an allowlist, so nothing the script sends can change it.",
    "",
    "These are the four functions a script may call, and `call_tool` underneath them. Every interface they name is declared under **Type declarations** below, and reading it beats guessing a field name — which is the most common way a script fails.",
    "",
    "```ts",
    buildStubParts().signatures,
    "",
    "/** The only capability injected into the sandbox. Prefer the four typed wrappers above. */",
    "declare function call_tool(name: string, args: Record<string, unknown>): unknown;",
    "```",
    "",
    "Example — tidy up a stale untimed backlog, writing only once:",
    "",
    "```js",
    "const w = lifeos_query({ entity: 'workload', horizonDays: 14 }).result;",
    "const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();",
    "const stale = w.backlog.filter(t => t.kind === 'review' && t.createdAt < cutoff);",
    "if (!stale.length) return { dismissed: 0 };",
    "const r = lifeos_apply({ ops: stale.map(t => ({ op: 'task.update', id: t.id, status: 'dismissed' })) });",
    "return { dismissed: r.applied, titles: stale.map(t => t.title) };",
    "```",
  ].join("\n");
}

/* ----------------------------------------------- what stays in tools/list */

/**
 * The short prose that goes in the published description, per tool.
 *
 * The split is the whole point of the reference file. `detail` is everything
 * worth knowing, and it is read in slices, on demand, by whoever needs it.
 * This is the part that has to be in front of every agent on every cold prompt
 * because without it the *first* call is wrong: the rule it would otherwise
 * guess, the default that surprises, the flag that decides whether anything is
 * written.
 *
 * Every sentence here is paid for by every connected client, so each one is
 * here because getting it wrong costs the user something real — not because it
 * is interesting. What is merely interesting is in the file.
 */
export const ESSENTIALS: Record<string, string> = {
  lifeos_day: [
    "`sections` trims the reply; the default is the day as a person would describe it (summary, agenda, pulse, vsYesterday, habits, tasks). `goals` and `dashboard` are opt-in, and `pulse`, `vsYesterday` and `dashboard` are omitted for a past `date`.",
    "A day runs from `dayResetTime` (04:00 by default), not midnight, so 01:00 belongs to the day before — `lifeDay` reports the exact stretch and the zone.",
    "Data-URI pictures are stripped, and `artOmitted` marks a row that had one.",
  ].join("\n\n"),

  lifeos_do: [
    "Address the thing by `id`, or by `name` and let Life OS find it: an exact title wins, otherwise a single substring match. Two matches is an error listing both rather than a guess.",
    "`complete` needs `kind` — a task and a habit pay different XP. Dismissing is not completing: on a repeating task it ends the series, where a plain miss carries the chain on.",
  ].join("\n\n"),

  lifeos_query: [
    "Pick an `entity`; the filters that do not apply to it are ignored.",
    "`tasks` defaults to `scope: \"all\"`, which includes tasks hidden behind a future `showAt` — leaving those out is what made created tasks look like they had vanished. In `workload`, `backlog` has **no time on it at all**: inventory, not a plan.",
    "Pictures are left out unless you pass `includeArt: true`; each one can be hundreds of kilobytes of data URI.",
  ].join("\n\n"),

  lifeos_apply: [
    "**All or nothing by default.** Every operation is checked before anything is written and the writes then run in one transaction, so a batch with a bad entry at position nine changes nothing at all. Pass `onError: \"skip\"` to let the good entries land instead.",
    "`dryRun: true` reports what would happen without writing. `task.bulk_dismiss` is its own dry run and changes nothing until `confirm: true`.",
    "The fields each of the twenty-six operations takes are in the reference — one sent with the wrong fields is refused by name, so it is worth the read.",
  ].join("\n\n"),

  lifeos_execute: [
    "Use it when the work is a loop, a filter or a join: \"dismiss every untimed review older than a month\", \"which habits have slipped while a goal stalled\". One call does what twenty would.",
    "Plain synchronous JavaScript — no `import`, no `require`, no `await`. `return` the value you want; only that comes back, truncated at `maxResultBytes` rather than refused. Callable inside: `lifeos_day`, `lifeos_do`, `lifeos_query`, `lifeos_apply`, and `call_tool(name, args)` under them. Nothing else exists — no network, no filesystem, no host object of any kind.",
    "**Writes are off unless you ask.** Without `allowWrites: true` a call to `lifeos_do` or `lifeos_apply` is refused and the script stops, naming the tool.",
    "**One visible step hides the operations inside it**, so every inner call comes back in `calls`. Read it, and say what actually happened rather than what you asked for.",
    "Budgets are enforced, not advisory: `timeoutMs`, `memoryBytes`, `maxCalls`, `maxResultBytes`. Overrunning one ends the run and says which.",
  ].join("\n\n"),
};

export const TOOL_EFFECTS: Record<string, Effect> = Object.fromEntries(
  TOOL_SPECS.map((t) => [t.name, t.effect]),
);

export const TOOL_NAMES: string[] = TOOL_SPECS.map((t) => t.name);

/** What a sandboxed script may call: the four tools, never itself. */
export const SANDBOX_TOOLS: string[] = TOOL_NAMES.filter(
  (n) => n !== "lifeos_execute",
);

/** The closed sets this instance accepts, for `lifeos_query {entity:"capabilities"}`. */
export const CAPABILITY_VOCABULARIES = {
  taskKinds: [...TASK_KINDS],
  activityTags: [...ACTIVITIES],
  repeatRules: [...REPEAT_RULES],
  webhookEvents: [...WEBHOOK_EVENTS],
  goalMetrics: [...GOAL_METRICS],
  // The operator and window sets a goal condition is written from. Without
  // them a model has the metric names and no way to compare against one.
  goalConditionOps: [...COMPARE_OPS],
  goalWindows: [...GOAL_WINDOWS],
  celebrationThemes: [...CELEBRATION_THEMES],
  notificationSounds: [...NOTIFICATION_SOUND_IDS],
};
