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
interface InField {
  t: Spec;
  d?: string;
  req?: true;
}

type InFields = Record<string, InField>;

function inputSchema(fields: InFields): Record<string, unknown> {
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
function inputTypeScript(fields: InFields): string {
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
  /** Everything after it. */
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
      "A day runs from `dayResetTime` (04:00 by default), not midnight, so 01:00 belongs to the day before. `lifeDay` reports the exact stretch and the zone, because this is the rule agents get wrong most often.",
      "",
      "`sections` trims the reply. The default is the whole day as a person would describe it: summary, agenda, pulse, vsYesterday, habits, tasks. Ask for `goals` to add them, or `dashboard` for the entire front-page payload — every habit, goal, quest, achievement, timeline block and series the user's own screen renders.",
      "",
      "`pulse`, `vsYesterday` and `dashboard` only mean anything about today, so they are omitted for a past `date` and `note` says why.",
      "",
      "Pictures are stripped from `habits` and `tasks` — the data-URI fields run to hundreds of kilobytes each and `artOmitted` marks a row that had one. `dashboard` is the exception and comes back verbatim, because the point of that section is to be exactly what the user's screen is rendering.",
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
      "Address the thing by `id`, or by `name` and let Life OS find it: an exact title wins, otherwise a single substring match. Two matches is an error listing both rather than a guess, because completing the wrong task spends the user's XP on it.",
      "",
      "Completing awards XP, fires any webhook you subscribed to, and spawns the next occurrence if it repeats. Dismissing is not completing: it stays in history, and on a repeating task it ends the series, where a plain miss would carry the chain on.",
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
      "One structured read for everything `lifeos_day` does not cover. Pick an `entity`; the filters that do not apply to it are ignored.",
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
        d: "What to read. `range` wants days/to, `history` wants query, `export` dumps every table.",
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
      "**All or nothing by default.** Every operation is checked before any of it is written, and the writes then run inside one transaction — so a batch with a bad entry at position nine changes nothing at all, rather than leaving nine things done and twenty-one not. Pass `onError: \"skip\"` for the old bulk-create behaviour instead: good entries land, and `results` reports each rejection with its index.",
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
export function buildStub(): string {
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

  // The interfaces, in a stable order so the bytes do not move between builds.
  for (const name of [...shapeNames].sort()) {
    const shape = SHAPES[name];
    if (shape) parts.push(shapeToTypeScript(name, shape));
  }

  return parts.join("\n\n");
}

function objectTypeScript(fields: Record<string, Spec>): string {
  const lines = Object.entries(fields).map(([key, spec]) => {
    const { name, optional } = splitKey(key);
    return `  ${name}${optional ? "?" : ""}: ${specToTypeScript(spec, "  ")};`;
  });
  return `{\n${lines.join("\n")}\n}`;
}

/* ------------------------------------------------- lifeos_execute's prose */

/**
 * `lifeos_execute`'s description, which is mostly the stub.
 *
 * Separate from the table because it has to be built after it: the stub
 * declares the other four tools, so it cannot be a literal inside the array
 * that defines them.
 */
export function describeExecute(): string {
  return [
    "Use it when the work is a loop, a filter or a join: \"dismiss every untimed review older than a month\", \"which habits have slipped while a goal stalled\", \"re-time tomorrow's blocks around the one that moved\". A single call does what twenty would, and you see one step instead of twenty.",
    "",
    "**That is the trade.** One visible step hides the operations inside it, so every inner call is logged and handed back to you in `calls` — check it, and say what actually happened rather than what you asked for.",
    "",
    "The program runs in QuickJS compiled to WebAssembly, in its own worker thread. There is no network, no filesystem, no environment, no host object of any kind: `call_tool` is the only thing reaching out, and the four functions below are the only things it reaches.",
    "",
    "Write plain synchronous JavaScript — no `import`, no `require`, no `await`, no modules. The calls below look synchronous and are. `return` the value you want; only that comes back, truncated at `maxResultBytes` rather than refused, with `truncated: true` to say so.",
    "",
    "**Writes are off unless you ask.** Without `allowWrites: true` a call to `lifeos_do` or `lifeos_apply` is refused and the script stops, naming the tool. Say so in the same call that needs it.",
    "",
    "Budgets are enforced, not advisory: wall clock, heap, call count and result size. Overrunning any of them ends the run and tells you which.",
    "",
    "```ts",
    buildStub(),
    "",
    "/** The only capability injected into the sandbox. Prefer the four typed wrappers above. */",
    "declare function call_tool(name: string, args: object): unknown;",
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

/* ----------------------------------------------------- the published table */

export interface PublishedTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

/**
 * The table `tools/list` returns. Built once at module load — it is immutable
 * and identical for every caller, which is what lets the stateless transport
 * make a fresh `Server` per request without rebuilding any of this.
 */
export const TOOLS: PublishedTool[] = TOOL_SPECS.map((tool) => ({
  name: tool.name,
  description: `${tool.summary}\n\n${
    tool.name === "lifeos_execute" ? describeExecute() : tool.detail
  }`,
  inputSchema: inputSchema(tool.input),
  outputSchema: outputSchema(tool.output),
}));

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
