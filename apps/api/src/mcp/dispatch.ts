/**
 * The five tools, over the services that already existed.
 *
 * `handleTool` is still one dispatcher — it was one before the collapse, over
 * fifty-six names, which is the only reason that collapse was a day's work
 * rather than a rewrite. It is also exactly what the sandbox needs: a function
 * from a name and an argument bag to a value, with nothing about transports or
 * JSON-RPC in it. `execute.ts` hands this same function to a QuickJS worker as
 * its one capability.
 *
 * Everything here takes a `CallContext`. It carries two things across a whole
 * request: whether anything was actually written, and the log of inner calls.
 * That is what lets twenty writes inside one script re-check goals once at the
 * end instead of twenty times, and it is what makes the audit trail possible
 * at all.
 */
import { getDb, type LifeOsDb } from "@life-os/db";
import {
  getDaySummary,
  getRangeSummary,
  searchHistory,
} from "../services/narrative.js";
import {
  currentLifeDay,
  getWorkload,
  selectForCleanup,
  withVisibility,
} from "../services/agent-view.js";
import { getAgenda } from "../services/agenda.js";
import {
  completeHabit,
  createHabit,
  deleteHabit,
  listHabits,
  rebalanceHabitXp,
  updateHabit,
} from "../services/habits.js";
import {
  createGoal,
  deleteGoal,
  evaluateGoals,
  listGoals,
  pendingCelebrations,
  updateGoal,
} from "../services/goals.js";
import {
  createProperty,
  deleteProperty,
  incrementProperty,
  listProperties,
  updateProperty,
} from "../services/properties.js";
import { runInitialSetup } from "../services/setup.js";
import { listDatabaseBackups, runBackup } from "../services/backups.js";
import { createStudySession, listStudySessions } from "../services/study.js";
import {
  completeTask,
  createTask,
  deleteTask,
  dismissTask,
  getTask,
  listCurrentTasks,
  listDueTasks,
  listOpenTasks,
  listTasks,
  markTaskNotified,
  updateTask,
} from "../services/tasks.js";
import {
  createWebhookTarget,
  deleteWebhookTarget,
  getWebhookTarget,
  listWebhookDeliveries,
  listWebhookTargets,
  testWebhookTarget,
  updateWebhookTarget,
} from "../services/webhook.js";
import { getDashboard } from "../services/dashboard.js";
import { getPulse, getVsYesterday } from "../services/snapshots.js";
import { injectQuest, listQuests } from "../services/quests.js";
import {
  exportAll,
  getGamificationConfig,
  getSettings,
  updateGamificationConfig,
  updateSettings,
} from "../services/settings.js";
import {
  createAchievement,
  listAchievements,
} from "../services/achievements.js";
import { sql } from "drizzle-orm";
import { MCP_SERVER_VERSION } from "./version.js";
import {
  APPLY_OPS,
  CAPABILITY_VOCABULARIES,
  DEFAULT_DAY_SECTIONS,
  QUERY_ENTITIES,
  SANDBOX_TOOLS,
  TOOL_EFFECTS,
  TOOL_NAMES,
  type ApplyOp,
  type DaySection,
  type QueryEntity,
} from "./tools.js";
import {
  referenceFor,
  referencePath,
  referenceTools,
  referenceUrl,
} from "./reference.js";
import { runExecute } from "./execute.js";
import { retirementError, unknownToolError } from "./retired.js";

/* ----------------------------------------------------------------- context */

/** One inner `call_tool`, as it appears in `lifeos_execute`'s audit. */
export interface ToolCallRecord {
  seq: number;
  name: string;
  args: unknown;
  ok: boolean;
  ms: number;
  bytes: number;
  error?: string;
}

/**
 * State for one `tools/call`, however many dispatches happen inside it.
 *
 * `dirty` replaces the old `READ_ONLY_TOOLS` set, which decided per call
 * whether to re-check goals. Per call was wrong twice over: a script doing
 * twenty writes re-checked twenty times, and three tools in that set were
 * listed as pure reads while the services behind them wrote — so a rollover
 * that marked tasks `missed` and spawned their next occurrences skipped the
 * re-check entirely, and a goal that had just come true did not fire.
 */
export interface CallContext {
  dirty: boolean;
  audit: ToolCallRecord[];
  /**
   * Inside a sandboxed script: whether the caller opted in to writes.
   * `undefined` means this is not a script, and the tool's own authorisation
   * applies.
   */
  allowWrites?: boolean;
}

export function newContext(): CallContext {
  return { dirty: false, audit: [] };
}

/** Today's life-day key — the day that rolls at `dayResetTime`, not midnight. */
function todayKey(db: LifeOsDb): string {
  return currentLifeDay(db).lifeDay;
}

/* --------------------------------------------------------------------- art */

/**
 * The picture fields, which are data URIs and run to hundreds of kilobytes.
 *
 * A list of twenty tasks carrying them is a reply no model can hold, and the
 * old `lifeos_list_tasks` returned them on every read. Stripped unless asked
 * for, and the URL variants are always kept — a link is cheap and is what a
 * caller usually wants anyway.
 */
const ART_FIELDS = [
  "imageData",
  "iconImageData",
  "backgroundImageData",
  "svg",
] as const;

function stripArt<T extends Record<string, unknown>>(row: T): T {
  const out = { ...row } as Record<string, unknown>;
  let touched = false;
  for (const field of ART_FIELDS) {
    if (out[field] !== undefined && out[field] !== null) {
      delete out[field];
      touched = true;
    } else {
      delete out[field];
    }
  }
  if (touched) out.artOmitted = true;
  return out as T;
}

function stripArtAll<T extends Record<string, unknown>>(
  rows: T[],
  includeArt: boolean,
): T[] {
  return includeArt ? rows : rows.map(stripArt);
}

/* --------------------------------------------------------------- lifeos_day */

function normalizeSections(raw: unknown, isToday: boolean): DaySection[] {
  const asked = Array.isArray(raw)
    ? (raw.filter((s) => typeof s === "string") as DaySection[])
    : DEFAULT_DAY_SECTIONS;
  const sections = asked.length ? asked : DEFAULT_DAY_SECTIONS;
  /*
   * A past day can only be answered from the summary, so it is forced in. Any
   * other section would otherwise leave `lifeDay` unknown, and reporting a
   * life-day we had not computed is exactly the kind of quiet wrongness the
   * `lifeDay` field exists to prevent.
   */
  if (!isToday && !sections.includes("summary")) {
    return ["summary", ...sections];
  }
  return sections;
}

/** The now-only sections, which mean nothing about a day that has ended. */
const TODAY_ONLY: DaySection[] = [
  "agenda",
  "pulse",
  "vsYesterday",
  "tasks",
  "dashboard",
];

function doDay(db: LifeOsDb, args: Record<string, unknown>) {
  const date = args.date ? String(args.date) : todayKey(db);
  const isToday = date === todayKey(db);
  const sections = normalizeSections(args.sections, isToday);
  const want = (s: DaySection) => sections.includes(s);

  const out: Record<string, unknown> = { date };
  const skipped: DaySection[] = [];

  if (want("summary")) {
    const summary = getDaySummary(db, date);
    out.summary = summary;
    out.story = summary.story;
    out.lifeDay = summary.lifeDay;
  } else {
    out.lifeDay = currentLifeDay(db);
  }

  for (const section of TODAY_ONLY) {
    if (want(section) && !isToday) skipped.push(section);
  }

  if (want("agenda") && isToday) {
    const agenda = getAgenda(db);
    out.agenda = stripArtAll(agenda.items as never[], false);
    out.anytime = stripArtAll(agenda.anytime as never[], false);
    out.counts = agenda.counts;
  }
  if (want("pulse") && isToday) out.pulse = getPulse(db);
  if (want("vsYesterday") && isToday) out.vsYesterday = getVsYesterday(db);
  if (want("habits")) {
    out.habits = stripArtAll(listHabits(db) as never[], false);
  }
  if (want("tasks") && isToday) {
    out.tasks = {
      current: stripArtAll(listCurrentTasks(db) as never[], false),
      dueReminders: stripArtAll(listDueTasks(db) as never[], false),
      open: stripArtAll(listOpenTasks(db) as never[], false),
    };
  }
  if (want("goals")) out.goals = listGoals(db);
  /*
   * Verbatim, art and all. This section exists so an agent can see exactly
   * what the user's screen is rendering; stripping it would make it a
   * different payload from the one the front page gets, which is the one
   * thing it must not be.
   */
  if (want("dashboard") && isToday) out.dashboard = getDashboard(db);

  const notes: string[] = [];
  if (skipped.length) {
    notes.push(
      `${skipped.join(", ")} describe how things stand now, so they are left out for ${date}. ` +
        `The summary is the whole of a past day.`,
    );
  }
  if (!sections.includes("dashboard")) {
    notes.push(
      "Pictures (imageData, iconImageData, backgroundImageData, svg) are omitted; artOmitted marks a row that had one.",
    );
  }
  if (notes.length) out.note = notes.join(" ");

  return out;
}

/* ---------------------------------------------------------------- lifeos_do */

/** Finding the thing the caller meant, by id or by what they called it. */
function resolveByName<T extends { id: string }>(
  rows: T[],
  label: (row: T) => string,
  name: string,
  noun: string,
): { row: T } | { error: string } {
  const needle = name.trim().toLowerCase();
  const exact = rows.filter((r) => label(r).toLowerCase() === needle);
  const pool = exact.length ? exact : rows.filter((r) =>
    label(r).toLowerCase().includes(needle),
  );

  if (pool.length === 1) return { row: pool[0]! };
  if (pool.length === 0) {
    return {
      error: `No open ${noun} matching "${name}". Open ${noun}s: ${
        rows.length
          ? rows
              .slice(0, 20)
              .map((r) => `"${label(r)}"`)
              .join(", ")
          : "none"
      }.`,
    };
  }
  /*
   * Never a guess. Completing the wrong task spends the user's XP on it and
   * tells them they did something they did not do, so an ambiguous name is an
   * error that lists the candidates and their ids.
   */
  return {
    error:
      `"${name}" matches ${pool.length} ${noun}s: ` +
      `${pool.map((r) => `"${label(r)}" (${r.id})`).join(", ")}. ` +
      `Pass one of those ids.`,
  };
}

function resolveTask(
  db: LifeOsDb,
  args: Record<string, unknown>,
): { task: ReturnType<typeof getTask> & object } | { error: string } {
  if (args.id) {
    const task = getTask(db, String(args.id));
    if (!task) return { error: `Task not found: ${String(args.id)}` };
    return { task };
  }
  if (!args.name) return { error: "Give either `id` or `name`." };

  const open = listTasks(db, { status: "active" });
  const found = resolveByName(open, (t) => t.title, String(args.name), "task");
  if ("error" in found) {
    // A name that matches nothing open may still match something already
    // dealt with, and "it is already done" is a far more useful answer than
    // "no such task".
    const settled = listTasks(db, {}).filter(
      (t) =>
        t.status !== "active" &&
        t.title.toLowerCase().includes(String(args.name).trim().toLowerCase()),
    );
    if (settled.length) {
      return {
        error:
          `No open task matching "${String(args.name)}", but "${settled[0]!.title}" ` +
          `is already ${settled[0]!.status}.`,
      };
    }
    return found;
  }
  return { task: found.row };
}

function resolveHabit(db: LifeOsDb, args: Record<string, unknown>) {
  const habits = listHabits(db);
  if (args.id) {
    const habit = habits.find((h) => h.id === String(args.id));
    if (!habit) return { error: `Habit not found: ${String(args.id)}` };
    return { habit };
  }
  if (!args.name) return { error: "Give either `id` or `name`." };
  const found = resolveByName(habits, (h) => h.name, String(args.name), "habit");
  return "error" in found ? found : { habit: found.row };
}

async function doDo(
  db: LifeOsDb,
  args: Record<string, unknown>,
  ctx: CallContext,
) {
  const action = String(args.action ?? "");
  const kind =
    args.kind === "habit" || args.kind === "task" ? args.kind : undefined;

  if (action === "log_study") {
    if (!args.title) throw new Error("log_study needs a `title`.");
    ctx.dirty = true;
    const result = createStudySession(db, {
      title: String(args.title),
      durationMinutes:
        args.durationMinutes === undefined
          ? null
          : Number(args.durationMinutes),
      qualityFlag: args.qualityFlag as never,
      linkedConceptSlug: args.linkedConceptSlug
        ? String(args.linkedConceptSlug)
        : null,
      note: args.note ? String(args.note) : null,
      source: "agent",
    });
    return {
      ok: true,
      action,
      kind: "study",
      id: result.session.id,
      title: result.session.title,
      xpAwarded: result.xpAwarded,
      totalXp: result.totalXp,
      study: result.session,
      unlockedAchievements: result.unlockedAchievements.filter(Boolean),
    };
  }

  if (action === "complete" && kind === "habit") {
    const found = resolveHabit(db, args);
    if ("error" in found) throw new Error(found.error);
    ctx.dirty = true;
    const result = completeHabit(db, found.habit.id, {
      note: args.note ? String(args.note) : null,
      source: "agent",
    });
    if ("error" in result && !("logId" in result)) {
      throw new Error(`${result.error} (${found.habit.name})`);
    }
    const done = result as Extract<typeof result, { logId: string }>;
    return {
      ok: true,
      action,
      kind: "habit",
      id: found.habit.id,
      title: found.habit.name,
      xpAwarded: done.xpAwarded,
      totalXp: done.totalXp,
      currentStreak: done.habit.currentStreak,
      streakRecovered: done.streakRecovered,
      habit: stripArt(done.habit as never),
      unlockedAchievements: done.unlockedAchievements.filter(Boolean),
    };
  }

  // Everything left addresses a task, and `kind` is only worth demanding
  // where it is genuinely ambiguous — which is `complete`.
  if (action === "complete" && kind === undefined) {
    throw new Error(
      'complete needs `kind`: "task" or "habit". They are the two nouns and completing the wrong one awards the wrong XP.',
    );
  }
  if (kind === "habit") {
    throw new Error(
      `A habit cannot be ${action}ed — only completed. Use lifeos_apply {op:"habit.update", active:false} to retire one.`,
    );
  }

  const found = resolveTask(db, args);
  if ("error" in found) throw new Error(found.error);
  const task = found.task;

  if (action === "complete") {
    ctx.dirty = true;
    const result = await completeTask(db, task.id, {
      note: args.note ? String(args.note) : null,
      source: "agent",
    });
    if ("error" in result) throw new Error(`${result.error} ("${task.title}")`);
    return {
      ok: true,
      action,
      kind: "task",
      id: task.id,
      title: result.task.title,
      xpAwarded: result.xpAwarded,
      task: stripArt(result.task as never),
      nextOccurrence: result.nextOccurrence
        ? stripArt(result.nextOccurrence as never)
        : null,
      study: result.study?.session ?? undefined,
    };
  }

  if (action === "dismiss") {
    ctx.dirty = true;
    const result = dismissTask(db, task.id);
    if ("error" in result) throw new Error(result.error);
    return {
      ok: true,
      action,
      kind: "task",
      id: task.id,
      title: result.task.title,
      task: stripArt(result.task as never),
    };
  }

  if (action === "mark_notified") {
    ctx.dirty = true;
    const result = markTaskNotified(db, task.id);
    if ("error" in result) throw new Error(result.error);
    return {
      ok: true,
      action,
      kind: "task",
      id: task.id,
      title: result.task.title,
      task: stripArt(result.task as never),
    };
  }

  throw new Error(
    `Unknown action "${action}". lifeos_do takes complete, dismiss, log_study or mark_notified.`,
  );
}

/* ------------------------------------------------------------- lifeos_query */

function clamp(raw: unknown, fallback: number, min: number, max: number) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

function doQuery(db: LifeOsDb, args: Record<string, unknown>) {
  const entity = String(args.entity ?? "") as QueryEntity;
  if (!(QUERY_ENTITIES as readonly string[]).includes(entity)) {
    throw new Error(
      `Unknown entity "${entity}". lifeos_query reads: ${QUERY_ENTITIES.join(", ")}.`,
    );
  }
  const art = args.includeArt === true;
  const only = args.id ? String(args.id) : null;

  const wrap = (result: unknown, note?: string) => ({
    entity,
    result,
    ...(Array.isArray(result) ? { count: result.length } : {}),
    ...(note ? { note } : {}),
  });

  switch (entity) {
    case "tasks": {
      const scope = String(args.scope ?? "all");
      let rows =
        scope === "current"
          ? listCurrentTasks(db)
          : scope === "due"
            ? listDueTasks(db)
            : listTasks(db, {
                status: args.status as never,
                kind: args.kind as never,
                visibleOnly: scope === "visible",
              });
      if (only) rows = rows.filter((t) => t.id === only);
      /*
       * Visibility attached on the `all` scope, because that is the scope
       * carrying the rows a client is not showing — and "I wrote it and
       * cannot find it" is the question that scope exists to answer.
       */
      const withState =
        scope === "all" ? rows.map((t) => withVisibility(t)) : rows;
      return wrap(
        stripArtAll(withState as never[], art),
        art
          ? undefined
          : "Pictures omitted; artOmitted marks a row that had one. Pass includeArt:true for the data URIs.",
      );
    }
    case "habits": {
      let rows = listHabits(db);
      if (only) rows = rows.filter((h) => h.id === only);
      return wrap(stripArtAll(rows as never[], art));
    }
    case "goals": {
      let rows = listGoals(db);
      if (args.pendingOnly === true) rows = rows.filter((g) => g.celebrationPending);
      if (only) rows = rows.filter((g) => g.id === only);
      return wrap(rows);
    }
    case "properties": {
      const rows = listProperties(db);
      const key = args.key ? String(args.key) : null;
      return wrap(key ? rows.filter((p) => p.key === key) : rows);
    }
    case "webhook_targets": {
      if (only) {
        const one = getWebhookTarget(db, only);
        return wrap(one ? [one] : []);
      }
      return wrap(listWebhookTargets(db));
    }
    case "webhook_deliveries":
      return wrap(listWebhookDeliveries(db, clamp(args.limit, 50, 1, 200)));
    case "achievements":
      return wrap(listAchievements(db));
    case "quests":
      return wrap(listQuests(db, args.forDate ? String(args.forDate) : undefined));
    case "study_sessions":
      return wrap(listStudySessions(db, clamp(args.limit, 50, 1, 200)));
    case "settings":
      return wrap(getSettings(db));
    case "xp_model": {
      const config = getGamificationConfig(db);
      const active = listHabits(db);
      return wrap(
        {
          dailyXpTarget: config.dailyXpTarget,
          growthStyle: config.growthStyle,
          baseMultipliers: config.baseMultipliers,
          activeHabitCount: active.length,
          totalWeight: active.reduce((a, h) => a + (h.xpWeight || 1), 0),
          shares: active.map((h) => ({
            id: h.id,
            name: h.name,
            xpWeight: h.xpWeight,
            baseXp: h.baseXp,
            extraXp: h.extraXp,
          })),
        },
        "How the pool is sliced and what the multipliers do is in the Life OS skill; these are this instance's live numbers.",
      );
    }
    case "capabilities":
      return wrap(
        {
          name: "Life OS",
          version: MCP_SERVER_VERSION,
          maxPinnedTasks: 2,
          ...CAPABILITY_VOCABULARIES,
          scheduleRule: "showAt <= remindAt < eventAt",
          tools: TOOL_NAMES,
          applyOps: [...APPLY_OPS],
          queryEntities: [...QUERY_ENTITIES],
        },
        "The closed sets this instance accepts. Procedure, the goal condition language and the setup narrative are in the Life OS skill.",
      );
    case "backups":
      return wrap(listDatabaseBackups());
    case "workload": {
      const workload = getWorkload(db, {
        horizonDays: clamp(args.horizonDays, 7, 1, 365),
      });
      return wrap({
        ...workload,
        due: stripArtAll(workload.due as never[], art),
        upcoming: stripArtAll(workload.upcoming as never[], art),
        missed: stripArtAll(workload.missed as never[], art),
        backlog: stripArtAll(workload.backlog as never[], art),
        hidden: stripArtAll(workload.hidden as never[], art),
      });
    }
    case "range":
      return wrap(
        getRangeSummary(
          db,
          args.to ? String(args.to) : todayKey(db),
          clamp(args.days, 7, 1, 90),
        ),
      );
    case "history": {
      const query = String(args.query ?? "").trim();
      if (!query) throw new Error('entity "history" needs a `query`.');
      return wrap(searchHistory(db, query, clamp(args.limit, 25, 1, 200)));
    }
    case "export":
      return wrap(exportAll(db));
    case "reference": {
      /*
       * A tool's reference page, over the wire.
       *
       * The main path is the file: the skill is a directory, each description
       * names its own tool's file, and an agent opens that one. This is the
       * fallback for an agent that has neither a filesystem nor a shell — a
       * hosted model behind an MCP gateway can still ask the server for the
       * page it was pointed at, and gets the same bytes from the same
       * generator rather than a second copy that can drift.
       */
      const want = args.tool === undefined ? "" : String(args.tool);
      if (!want) {
        return wrap(
          {
            tools: referenceTools(),
            paths: referenceTools().map((name) => referencePath(name)),
            note: `One page per tool. Pass \`tool\` — \`lifeos_query {entity: "reference", tool: "lifeos_apply"}\` — and read that page rather than all five.`,
          },
          `${referenceTools().length} reference pages, one per tool.`,
        );
      }
      const markdown = referenceFor(want);
      if (!markdown) {
        throw new Error(
          `No reference page for \`${want}\`. There is one per tool: ` +
            `${TOOL_NAMES.join(", ")}.`,
        );
      }
      return wrap(
        {
          tool: want,
          path: referencePath(want),
          url: referenceUrl(want),
          markdown,
        },
        `${referencePath(want)} — the whole page, as committed.`,
      );
    }
  }
}

/* ------------------------------------------------------------- lifeos_apply */

type OpArgs = Record<string, unknown>;

interface OpOk {
  id?: string;
  title?: string;
  result?: unknown;
}

/**
 * One operation.
 *
 * `check` runs before anything is written and `run` inside the transaction —
 * the same two-phase shape as `updateWebhookTarget`, where a refusal returns
 * before the single `db.update` so nothing can be left half-applied. The
 * transaction is the backstop for what `check` cannot know in advance, like a
 * schedule the service rejects or an open-task ceiling.
 *
 * `after` runs once the batch has committed, and is only for the two things
 * that must not be inside a transaction: a webhook test, which leaves the
 * machine, and a backup, which is `VACUUM INTO` on a second connection and
 * would deadlock against our own write lock.
 */
interface OpHandler {
  check?(db: LifeOsDb, op: OpArgs): string | null;
  run?(db: LifeOsDb, op: OpArgs): OpOk;
  after?(db: LifeOsDb, op: OpArgs): Promise<OpOk>;
}

/** `field is required` for the obvious cases, checked before any write. */
function need(op: OpArgs, ...fields: string[]): string | null {
  const missing = fields.filter(
    (f) => op[f] === undefined || op[f] === null || op[f] === "",
  );
  return missing.length
    ? `${String(op.op)} needs ${missing.map((f) => `\`${f}\``).join(" and ")}`
    : null;
}

/** Strip the `op` key, so the rest can go straight to a service. */
function body(op: OpArgs): OpArgs {
  const { op: _op, ...rest } = op;
  return rest;
}

/** A service that answers `{error}` refuses the batch. */
function must<T extends object>(result: T | { error: string }): T {
  if (result && typeof result === "object" && "error" in result) {
    throw new Error(String((result as { error: string }).error));
  }
  return result as T;
}

const OPS: Record<ApplyOp, OpHandler> = {
  "task.create": {
    check: (_db, op) => need(op, "title"),
    run: (db, op) => {
      const created = must(createTask(db, body(op) as never));
      const task = withVisibility(created.task);
      return {
        id: task.id,
        title: task.title,
        result: stripArt(task as never),
      };
    },
  },
  "task.update": {
    check: (db, op) =>
      need(op, "id") ??
      (getTask(db, String(op.id)) ? null : `Task not found: ${String(op.id)}`),
    run: (db, op) => {
      const { id, ...patch } = body(op);
      const updated = must(updateTask(db, String(id), patch as never));
      return {
        id: updated.task.id,
        title: updated.task.title,
        result: stripArt(updated.task as never),
      };
    },
  },
  "task.delete": {
    check: (db, op) =>
      need(op, "id") ??
      (getTask(db, String(op.id)) ? null : `Task not found: ${String(op.id)}`),
    run: (db, op) => {
      const task = getTask(db, String(op.id));
      deleteTask(db, String(op.id));
      return { id: String(op.id), title: task?.title, result: { ok: true } };
    },
  },
  "task.bulk_dismiss": {
    run: (db, op) => {
      const matched = selectForCleanup(db, {
        status: op.status as never,
        kind: op.kind as never,
        createdBefore: op.createdBefore as string | undefined,
        untimedOnly: Boolean(op.untimedOnly),
        titleContains: op.titleContains as string | undefined,
      });
      const summary = matched.map((t) => ({
        id: t.id,
        title: t.title,
        kind: t.kind,
        eventAt: t.eventAt,
        createdAt: t.createdAt,
      }));

      // Its own dry run on top of the batch's, because a cleanup that guesses
      // wrong takes out real work and the caller cannot see what it would hit.
      if (op.confirm !== true) {
        return {
          result: {
            dryRun: true,
            wouldDismiss: matched.length,
            tasks: summary,
            note: "Nothing was changed. Check this list, back up with {op:\"backup.now\"}, then send it again with confirm:true.",
          },
        };
      }

      const failed: { id: string; error: string }[] = [];
      for (const task of matched) {
        const result = dismissTask(db, task.id);
        if ("error" in result) {
          failed.push({ id: task.id, error: String(result.error) });
        }
      }
      return {
        result: {
          dryRun: false,
          dismissed: matched.length - failed.length,
          failed,
          tasks: summary,
        },
      };
    },
  },

  "habit.create": {
    check: (_db, op) => need(op, "name"),
    run: (db, op) => {
      const habit = createHabit(db, body(op) as never);
      return {
        id: habit.id,
        title: habit.name,
        result: stripArt(habit as never),
      };
    },
  },
  "habit.update": {
    check: (db, op) =>
      need(op, "id") ??
      (listHabits(db).some((h) => h.id === String(op.id))
        ? null
        : `Habit not found: ${String(op.id)}`),
    run: (db, op) => {
      const { id, ...patch } = body(op);
      const habit = updateHabit(db, String(id), patch as never);
      if (!habit) throw new Error(`Habit not found: ${String(id)}`);
      return {
        id: habit.id,
        title: habit.name,
        result: stripArt(habit as never),
      };
    },
  },
  "habit.delete": {
    check: (_db, op) => need(op, "id"),
    run: (db, op) => ({
      id: String(op.id),
      result: { ok: deleteHabit(db, String(op.id)) },
    }),
  },

  "goal.create": {
    check: (_db, op) => need(op, "title"),
    run: (db, op) => {
      const created = must(createGoal(db, body(op) as never));
      return {
        id: created.goal.id,
        title: created.goal.title,
        result: created.goal,
      };
    },
  },
  "goal.update": {
    check: (_db, op) => need(op, "id"),
    run: (db, op) => {
      const { id, ...patch } = body(op);
      const result = updateGoal(db, String(id), patch as never);
      if (!result) throw new Error(`Goal not found: ${String(id)}`);
      const goal = must(result);
      return { id: goal.id, title: goal.title, result: goal };
    },
  },
  "goal.delete": {
    check: (_db, op) => need(op, "id"),
    run: (db, op) => ({
      id: String(op.id),
      result: deleteGoal(db, String(op.id)),
    }),
  },
  "goal.evaluate": {
    run: (db) => ({
      result: {
        evaluated: evaluateGoals(db),
        awaitingCelebration: pendingCelebrations(db).map((g) => ({
          id: g.id,
          title: g.title,
          conditionMetAt: g.conditionMetAt,
        })),
      },
    }),
  },

  "property.define": {
    check: (_db, op) => need(op, "key", "label"),
    run: (db, op) => {
      const created = must(createProperty(db, body(op) as never));
      return {
        id: created.property.uid,
        title: created.property.key,
        result: created.property,
      };
    },
  },
  "property.set": {
    check: (_db, op) => need(op, "key"),
    run: (db, op) => {
      const { key, ...patch } = body(op);
      const prop = updateProperty(db, String(key), patch as never);
      if (!prop) throw new Error(`Unknown property: ${String(key)}`);
      return { id: prop.uid, title: prop.key, result: prop };
    },
  },
  "property.increment": {
    check: (_db, op) => need(op, "key"),
    run: (db, op) => {
      const result = must(
        incrementProperty(
          db,
          String(op.key),
          typeof op.by === "number" ? op.by : 1,
          "mcp",
        ),
      );
      return {
        id: result.property.uid,
        title: result.property.key,
        result,
      };
    },
  },
  "property.delete": {
    check: (_db, op) => need(op, "key"),
    run: (db, op) => ({
      title: String(op.key),
      result: deleteProperty(db, String(op.key)),
    }),
  },

  "webhook.create": {
    check: (_db, op) => need(op, "name", "url"),
    run: (db, op) => {
      const target = must(createWebhookTarget(db, body(op) as never));
      return { id: target.id, title: target.name, result: target };
    },
  },
  "webhook.update": {
    check: (db, op) =>
      need(op, "id") ??
      (getWebhookTarget(db, String(op.id))
        ? null
        : `Webhook target not found: ${String(op.id)}`),
    run: (db, op) => {
      const { id, ...patch } = body(op);
      const target = must(updateWebhookTarget(db, String(id), patch as never));
      return { id: target.id, title: target.name, result: target };
    },
  },
  "webhook.delete": {
    check: (_db, op) => need(op, "id"),
    run: (db, op) => ({
      id: String(op.id),
      result: deleteWebhookTarget(db, String(op.id)),
    }),
  },
  "webhook.test": {
    check: (db, op) =>
      need(op, "id") ??
      (getWebhookTarget(db, String(op.id))
        ? null
        : `Webhook target not found: ${String(op.id)}`),
    after: async (db, op) => {
      const result = await testWebhookTarget(db, String(op.id));
      // A missing target throws; a target that exists and rejected the
      // delivery is a *result* — that is exactly what was asked for.
      if (!("ok" in result)) throw new Error(String(result.error));
      return { id: String(op.id), result };
    },
  },

  "achievement.create": {
    check: (_db, op) => need(op, "key", "title", "description"),
    run: (db, op) => {
      const made = createAchievement(db, body(op) as never);
      return { id: made.id, title: made.title, result: made };
    },
  },
  "quest.inject": {
    check: (_db, op) => need(op, "title"),
    run: (db, op) => {
      const quest = injectQuest(db, body(op) as never);
      return { id: quest.id, title: quest.title, result: quest };
    },
  },
  "settings.update": {
    run: (db, op) => ({ result: updateSettings(db, body(op) as never) }),
  },
  "xp.update_rules": {
    run: (db, op) => ({ result: updateGamificationConfig(db, body(op) as never) }),
  },
  "xp.rebalance": {
    run: (db) => ({ result: { shares: rebalanceHabitXp(db) } }),
  },
  "backup.now": {
    after: async (db) => {
      const result = runBackup(db, { force: true });
      if (!result.ok) throw new Error(result.error);
      return { result };
    },
  },
  "setup.instance": {
    run: (db, op) => ({ result: runInitialSetup(db, body(op) as never) }),
  },
};

export interface OpOutcome {
  index: number;
  op: string;
  ok: boolean;
  id?: string;
  title?: string;
  result?: unknown;
  error?: string;
}

async function doApply(
  db: LifeOsDb,
  args: Record<string, unknown>,
  ctx: CallContext,
) {
  const ops = Array.isArray(args.ops) ? (args.ops as OpArgs[]) : null;
  if (!ops || !ops.length) {
    throw new Error(
      `lifeos_apply needs a non-empty \`ops\` array. Operations: ${APPLY_OPS.join(", ")}.`,
    );
  }
  const onError = args.onError === "skip" ? "skip" : "rollback";
  const dryRun = args.dryRun === true;

  /* ---- phase one: judge every operation, having written nothing ---- */
  const problems: OpOutcome[] = [];
  ops.forEach((op, index) => {
    const name = String(op?.op ?? "");
    const handler = OPS[name as ApplyOp];
    if (!handler) {
      problems.push({
        index,
        op: name,
        ok: false,
        error: `Unknown operation "${name}". lifeos_apply does: ${APPLY_OPS.join(", ")}.`,
      });
      return;
    }
    const complaint = handler.check?.(db, op);
    if (complaint) problems.push({ index, op: name, ok: false, error: complaint });
  });

  if (problems.length && onError === "rollback") {
    /*
     * The refusal returns before anything is written, which is what keeps it
     * total. Reported as a result rather than thrown, so the caller gets every
     * complaint at once instead of fixing them one round trip at a time.
     */
    return {
      ok: false,
      applied: 0,
      failed: problems.length,
      dryRun,
      onError,
      results: problems,
      error:
        `Refused the whole batch: ${problems.length} of ${ops.length} operations ` +
        `would not apply, so none of them were. Nothing was written. ` +
        `Fix them, or pass onError:"skip" to apply the rest.`,
    };
  }

  if (dryRun) {
    return {
      ok: !problems.length,
      applied: 0,
      failed: problems.length,
      dryRun: true,
      onError,
      results: ops.map((op, index) => {
        const bad = problems.find((p) => p.index === index);
        return (
          bad ?? { index, op: String(op?.op ?? ""), ok: true, result: "would apply" }
        );
      }),
      error: problems.length ? "Some operations would not apply." : undefined,
    };
  }

  /* ---- phase two: write, inside one transaction ---- */
  const results: OpOutcome[] = [];
  const deferred: { index: number; op: OpArgs; handler: OpHandler }[] = [];
  const skipping = new Set(problems.map((p) => p.index));
  results.push(...problems);

  let open = false;
  /* Which operation we are on, so a rollback can say which one caused it. */
  let at = { index: -1, op: "" };
  try {
    db.run(sql`BEGIN IMMEDIATE`);
    open = true;

    for (const [index, op] of ops.entries()) {
      if (skipping.has(index)) continue;
      const name = String(op.op);
      const handler = OPS[name as ApplyOp]!;
      at = { index, op: name };

      if (!handler.run) {
        // Nothing to do in the transaction; it happens after the commit.
        deferred.push({ index, op, handler });
        continue;
      }

      if (onError === "skip") {
        /*
         * A savepoint per operation. "skip" promises that a bad entry does not
         * discard the good ones *and* does not leave its own half-write
         * behind — a service can write one row and refuse on the next.
         */
        const point = `op_${index}`;
        db.run(sql.raw(`SAVEPOINT ${point}`));
        try {
          const outcome = handler.run(db, op);
          db.run(sql.raw(`RELEASE ${point}`));
          ctx.dirty = true;
          results.push({ index, op: name, ok: true, ...outcome });
        } catch (error) {
          db.run(sql.raw(`ROLLBACK TO ${point}`));
          db.run(sql.raw(`RELEASE ${point}`));
          results.push({
            index,
            op: name,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        continue;
      }

      const outcome = handler.run(db, op);
      ctx.dirty = true;
      results.push({ index, op: name, ok: true, ...outcome });
    }

    db.run(sql`COMMIT`);
    open = false;
  } catch (error) {
    if (open) {
      try {
        db.run(sql`ROLLBACK`);
      } catch {
        /* Already unwound; the throw below is the thing that matters. */
      }
    }
    const message = error instanceof Error ? error.message : String(error);
    /*
     * Nothing survived, so nothing is reported as applied — not even the
     * operations that had already run before this one threw. That is the
     * whole promise: the caller does not have to work out how far it got.
     */
    return {
      ok: false,
      applied: 0,
      failed: 1,
      dryRun: false,
      onError,
      results: [
        ...problems,
        { index: at.index, op: at.op, ok: false, error: message },
      ],
      error:
        `Rolled back at operation ${at.index} (${at.op}): the whole batch was ` +
        `undone and nothing was written. ${message}`,
    };
  }

  /* ---- after the commit: the two things that cannot be in a transaction ---- */
  for (const { index, op, handler } of deferred) {
    const name = String(op.op);
    try {
      const outcome = await handler.after!(db, op);
      ctx.dirty = true;
      results.push({ index, op: name, ok: true, ...outcome });
    } catch (error) {
      results.push({
        index,
        op: name,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  results.sort((a, b) => a.index - b.index);
  const applied = results.filter((r) => r.ok).length;
  const failed = results.length - applied;
  return {
    ok: failed === 0,
    applied,
    failed,
    dryRun: false,
    onError,
    results,
    error: failed
      ? `${failed} of ${ops.length} operations failed; the rest were applied because onError was "skip".`
      : undefined,
  };
}

/* ---------------------------------------------------------------- dispatch */

/**
 * One name, one argument bag, one value.
 *
 * Deliberately free of transport and of JSON-RPC: this is what `server.ts`
 * wraps in a `content` payload and what `execute.ts` hands to a sandbox as its
 * single capability. Errors throw; the two callers decide how to present them.
 */
export async function handleTool(
  name: string,
  args: Record<string, unknown>,
  ctx: CallContext = newContext(),
): Promise<unknown> {
  const db = getDb();

  switch (name) {
    case "lifeos_day": {
      // `derived`: the services behind pulse, vsYesterday and dashboard
      // refresh today's snapshot and roll expired tasks over. Marking the
      // request dirty is what makes goals get re-checked after a rollover
      // actually changed rows — which the old read-only set missed.
      ctx.dirty = true;
      return doDay(db, args);
    }
    case "lifeos_do":
      return doDo(db, args, ctx);
    case "lifeos_query":
      return doQuery(db, args);
    case "lifeos_apply":
      return doApply(db, args, ctx);
    case "lifeos_execute":
      // `sandboxCall`, not `handleTool`: the script goes through the write
      // gate and the four-tool allowlist, never the raw dispatcher.
      return runExecute(args, ctx, sandboxCall);
  }

  const retired = retirementError(name);
  throw new Error(retired ?? unknownToolError(name));
}

/**
 * The dispatcher a sandboxed script gets: the same one, with the write gate in
 * front of it.
 *
 * The gate is on the host side and reads the tool table, never anything the
 * script passed. A script that renames `lifeos_apply` or reaches for
 * `lifeos_execute` to recurse gets the same refusal as one that asks plainly.
 */
export async function sandboxCall(
  name: string,
  args: Record<string, unknown>,
  ctx: CallContext,
): Promise<unknown> {
  if (!SANDBOX_TOOLS.includes(name)) {
    const retired = retirementError(name);
    throw new Error(
      retired ??
        `A script may only call ${SANDBOX_TOOLS.join(", ")} — not \`${name}\`.`,
    );
  }
  if (TOOL_EFFECTS[name] === "write" && ctx.allowWrites !== true) {
    throw new Error(
      `\`${name}\` writes, and this lifeos_execute call did not pass allowWrites:true. ` +
        `Nothing was written. Send the same code again with allowWrites:true if the change is intended.`,
    );
  }
  return handleTool(name, args, ctx);
}
