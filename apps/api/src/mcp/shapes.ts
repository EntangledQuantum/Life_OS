/**
 * One description of every shape the MCP tools return, in a form that compiles
 * to both of the things that need it.
 *
 * Two consumers, and they must not be allowed to drift:
 *
 * 1. `outputSchema` on each tool, which is protocol — a client may validate
 *    our replies against it, so a schema that disagrees with the code is worse
 *    than no schema at all.
 * 2. The TypeScript declaration embedded in `lifeos_execute`'s description.
 *    That stub is what makes a generated script address the right keys, and
 *    precise return shapes are the single highest-value thing in the whole
 *    code-execution path: a script written against `-> object` has to guess at
 *    every property name, and it guesses wrong.
 *
 * Writing those two by hand means writing the same 40 field names twice and
 * letting them disagree on the third edit. So neither is written: both are
 * generated from the table below. Nothing off the shelf does this for the
 * TypeScript MCP SDK, and at this size it does not need to — the whole
 * generator is `toJsonSchema` and `toTypeScript` further down.
 *
 * ## The spec language
 *
 * A field's type is a string in a deliberately tiny grammar:
 *
 * - `string` `number` `integer` `boolean` `unknown` `json` — leaves.
 *   `json` is "any JSON value", which is what a free-form `meta` bag is.
 * - `Task`, `Habit`, … — a reference to another named shape in `SHAPES`.
 * - any of those with `[]` — an array of it.
 * - any of those with `|null` — nullable. On a reference this becomes an
 *   `anyOf`, because `{"$ref":…,"type":"null"}` is not a thing.
 *
 * A key ending in `?` is optional: the key may be absent entirely, which is
 * different from present-and-null and matters to a script doing `in` checks.
 *
 * `{ e: [...] }` is a closed set of strings, and `{ o: {...} }` is an object
 * written inline — used where a shape appears exactly once and naming it would
 * add a hop for the reader without adding information.
 */

/** A closed set of string values. */
export interface EnumSpec {
  e: readonly string[];
  /** Null is also allowed. */
  nullable?: boolean;
  /** An array of the enum rather than one value. */
  list?: boolean;
}

/** An object written where it is used, rather than named in `SHAPES`. */
export interface InlineSpec {
  o: Record<string, Spec>;
  /** An array of the object. */
  list?: boolean;
  nullable?: boolean;
}

export type Spec = string | EnumSpec | InlineSpec;

export interface Shape {
  /** The full note, which goes in the stub above the interface. */
  doc?: string;
  /**
   * A phrase for the JSON Schema, where the whole note would not pay for
   * itself. Used only where the shape has a rule a consumer must not miss.
   */
  brief?: string;
  fields: Record<string, Spec>;
}

function isEnum(spec: Spec): spec is EnumSpec {
  return typeof spec === "object" && "e" in spec;
}

function isInline(spec: Spec): spec is InlineSpec {
  return typeof spec === "object" && "o" in spec;
}

/* ------------------------------------------------------------------ shapes */

/**
 * The named shapes.
 *
 * Field order is the order a reader wants them in, and it is stable: it ends up
 * in `tools/list`, which clients cache by exact bytes.
 */
export const SHAPES: Record<string, Shape> = {
  LifeDay: {
    brief: "The day starts at dayResetTime (04:00 by default), not midnight, so 01:00 belongs to the day before.",
    doc: "Which stretch of real time a date covers. The day starts at dayResetTime (04:00 by default), not midnight — 01:00 belongs to the day before. This is the rule agents get wrong most often, so it is reported rather than described.",
    fields: {
      lifeDay: "string",
      lifeDayStart: "string",
      lifeDayEnd: "string",
      dayResetTime: "string",
      timezone: "string",
    },
  },

  AgendaItem: {
    brief: "One row of the day; source says whether to complete a habit or a task, and refId is its id.",
    doc: "One row of the day, whatever table it came from. A habit with a time and a task with a time are the same thing here; `source` says which one to complete and `refId` is its id.",
    fields: {
      id: "string",
      source: { e: ["habit", "task"] },
      refId: "string",
      title: "string",
      subtitle: "string|null",
      emoji: "string|null",
      activityTag: "string|null",
      kind: { e: ["task", "study", "review", "reminder"], nullable: true },
      at: "string|null",
      durationMinutes: "number|null",
      startHour: "number|null",
      endHour: "number|null",
      state: { e: ["upcoming", "now", "done", "overdue", "anytime"] },
      done: "boolean",
      xp: "number",
      streak: "number|null",
      habitId: "string|null",
      themeColor: "string|null",
      iconImage: "string|null",
    },
  },

  Task: {
    brief: "One of the two nouns.",
    doc: "One of the two nouns. Everything the user has to do is one of these: a thing with an optional time, an optional repeat, optional XP, optional links and an optional card presentation.",
    fields: {
      id: "string",
      kind: { e: ["task", "study", "review", "reminder"] },
      title: "string",
      subtitle: "string|null",
      body: "string|null",
      purpose: "string|null",
      status: { e: ["active", "done", "dismissed", "missed"] },
      activityTag: "string|null",
      showAt: "string|null",
      eventAt: "string|null",
      durationMinutes: "number|null",
      remindAt: "string|null",
      notifiedAt: "string|null",
      repeatRule: { e: ["none", "daily", "weekly", "spaced"] },
      repeatIndex: "number",
      repeatOffsetsDays: "number[]|null",
      xpOnComplete: "number",
      webhookOnComplete: "boolean",
      webhookOnInteract: "boolean",
      resources: {
        o: { label: "string", url: "string", "kind?": "string" },
        list: true,
      },
      cardStyle: "json|null",
      habitId: "string|null",
      linkedTaskId: "string|null",
      slot: "number|null",
      emoji: "string|null",
      themeColor: "string|null",
      imageUrl: "string|null",
      iconImageUrl: "string|null",
      ctaLabel: "string|null",
      ctaLink: "string|null",
      control: "json|null",
      progress: "number",
      sound: "boolean",
      flash: "boolean",
      source: { e: ["agent", "user"] },
      meta: "json|null",
      completedAt: "string|null",
      createdAt: "string",
      updatedAt: "string",
      "imageData?":
        "string|null",
      "iconImageData?": "string|null",
      "svg?": "string|null",
      "visibility?": "Visibility|null",
    },
  },

  Visibility: {
    brief: "Why a task is or is not in the lists.",
    doc: "Why a task is or is not in the lists. Attached to a task the moment it is written, so \"I created it and then could not find it\" is answered where it would otherwise start.",
    fields: {
      state: { e: ["visible", "hidden_until_show_at", "not_active"] },
      visibleFrom: "string|null",
      visibleInMinutes: "number|null",
      note: "string",
    },
  },

  Habit: {
    brief: "The other noun, with today's state joined on.",
    doc: "The other noun, with today's state already joined on. A habit with a scheduledTime is on the timeline at that slot every day from this one row — it needs no companion task.",
    fields: {
      id: "string",
      name: "string",
      emoji: "string",
      category: "string",
      frequencyRule: "string",
      scheduledTime: "string|null",
      durationMinutes: "number|null",
      preferredTimeWindow: "string|null",
      anchor: "string|null",
      linkedGoalId: "string|null",
      isTiny: "boolean",
      baseXp: "number",
      extraXp: "number",
      xpWeight: "number",
      active: "boolean",
      notes: "string|null",
      themeColor: "string",
      themeGraphic: { e: ["ring", "liquid", "tree", "flame", "none"] },
      iconKey: "string|null",
      iconImageUrl: "string|null",
      backgroundImageUrl: "string|null",
      artOverlay: "number|null",
      completedToday: "boolean",
      todayLogId: "string|null",
      currentStreak: "number",
      longestStreak: "number",
      history7: "boolean[]",
      totalCompletions: "number",
      createdAt: "string",
      updatedAt: "string",
      deletedAt: "string|null",
      "iconImageData?": "string|null",
      "backgroundImageData?": "string|null",
    },
  },

  GoalTier: {
    brief: "One rung of a goal's ladder; rank 1 is reached first.",
    doc: "One rung of a goal's rarity ladder: the same goal at a different height, with its own condition, words, art and celebration. rank 1 is reached first.",
    fields: {
      id: "string",
      goalId: "string",
      rank: "integer",
      label: "string",
      title: "string|null",
      description: "string|null",
      condition: "json|null",
      theme: { e: ["spark", "ember", "gold", "frost", "aurora", "void"] },
      themeColor: "string|null",
      emoji: "string|null",
      progressPct: "number",
      metAt: "string|null",
      celebrationSeenAt: "string|null",
      celebrationPending: "boolean",
      conditionDetail: "string[]",
      createdAt: "string",
      updatedAt: "string",
    },
  },

  Goal: {
    brief: "achieved is only reached after the user has watched the celebration.",
    doc: "An agent-set target with a machine-checkable condition, re-checked after every change. `achieved` is only reached after the user has watched the celebration: a goal whose condition is already true stays `active` with conditionMetAt set and celebrationPending true.",
    fields: {
      id: "string",
      title: "string",
      description: "string|null",
      status: { e: ["active", "paused", "achieved", "abandoned"] },
      targetDate: "string|null",
      whyItMatters: "string|null",
      progressPct: "number",
      ownerKind: { e: ["agent", "user"] },
      condition: "json|null",
      autoCheck: "boolean",
      conditionMetAt: "string|null",
      celebrationSeenAt: "string|null",
      celebrationPending: "boolean",
      conditionDetail: "string[]",
      emoji: "string",
      themeColor: "string",
      iconImageUrl: "string|null",
      backgroundImageUrl: "string|null",
      artOverlay: "number|null",
      tiers: "GoalTier[]",
      currentTier: "GoalTier|null",
      nextTier: "GoalTier|null",
      pendingTier: "GoalTier|null",
      createdAt: "string",
      updatedAt: "string",
    },
  },

  Property: {
    brief: "An agent-defined counter that goal conditions read; uid is stable and never reused.",
    doc: "An agent-defined counter that goal conditions read. `uid` is stable and never reused, so your own records can be keyed to it even if `key` is later relabelled.",
    fields: {
      uid: "string",
      key: "string",
      label: "string",
      kind: { e: ["counter", "number", "text", "json"] },
      value: "number|null",
      textValue: "string|null",
      unit: "string|null",
      description: "string|null",
      createdBy: "string|null",
      createdAt: "string",
      updatedAt: "string",
    },
  },

  WebhookTarget: {
    brief: "The secret is never returned, only whether one is set.",
    doc: "Where Life OS delivers completions. The secret is never returned — only whether one is set. An empty `events` means every event.",
    fields: {
      id: "string",
      name: "string",
      preset: { e: ["hermes", "openclaw", "generic"] },
      url: "string",
      secretSet: "boolean",
      events: "string[]",
      active: "boolean",
      createdAt: "string",
      updatedAt: "string",
    },
  },

  WebhookDelivery: {
    brief: "One delivery attempt.",
    doc: "One delivery attempt, so you can find out whether you actually heard about something.",
    fields: {
      id: "string",
      targetId: "string",
      event: "string",
      attempt: "integer",
      status: { e: ["pending", "delivered", "failed"] },
      responseStatus: "integer|null",
      error: "string|null",
      createdAt: "string",
      deliveredAt: "string|null",
    },
  },

  Achievement: {
    fields: {
      id: "string",
      key: "string",
      title: "string",
      description: "string",
      emoji: "string",
      xpBonus: "number",
      unlockedAt: "string|null",
    },
  },

  Quest: {
    fields: {
      id: "string",
      title: "string",
      description: "string|null",
      targetCount: "integer",
      progressCount: "integer",
      xpBonus: "number",
      forDate: "string|null",
      completedAt: "string|null",
      createdAt: "string",
    },
  },

  StudySession: {
    fields: {
      id: "string",
      title: "string",
      linkedBookSlug: "string|null",
      linkedConceptSlug: "string|null",
      durationMinutes: "number|null",
      pages: "number|null",
      qualityFlag: {
        e: ["normal", "struggle", "inspired", "feynman", "retrieval"],
      },
      note: "string|null",
      generatedSummary: "string|null",
      source: { e: ["agent", "user"] },
      createdAt: "string",
    },
  },

  Settings: {
    brief: "Every field is writable through lifeos_apply, op settings.update.",
    doc: "Every field here is writable through lifeos_apply {op:'settings.update'}. `timezone` is always resolved, never null — an agent elsewhere needs it to schedule in the user's day rather than its own.",
    fields: {
      gamificationEnabled: "boolean",
      streaksEnabled: "boolean",
      pointsEnabled: "boolean",
      achievementsEnabled: "boolean",
      questsEnabled: "boolean",
      celebrationIntensity: { e: ["full", "minimal", "off"] },
      accentTheme: { e: ["nebula", "quantum", "terminal", "ember"] },
      reducedMotion: "boolean",
      notificationSound: "string",
      doNotDisturb: "boolean",
      quietHoursSilent: "boolean",
      reminderLeadMinutes: "number",
      plannedWake: "string",
      plannedSleepStart: "string",
      plannedSleepEnd: "string",
      quietHoursStart: "string",
      quietHoursEnd: "string",
      dayResetTime: "string",
      timezone: "string",
      storageMode: { e: ["local", "supabase"] },
      supabaseUrl: "string|null",
      supabaseKeySet: "boolean",
      agentWebhookUrl: "string|null",
      agentWebhookSecretSet: "boolean",
      backupsEnabled: "boolean",
      backupIntervalHours: "number",
      backupKeep: "number",
      lastBackupAt: "string|null",
    },
  },

  DaySummary: {
    brief: "story is a line you can quote; the rest is the evidence.",
    doc: "What actually happened on one day, already summarised. `story` is a line you can quote; everything else is the evidence behind it.",
    fields: {
      date: "string",
      lifeDay: "LifeDay",
      story: "string",
      xp: { o: { earned: "number", target: "number", efficiencyPct: "number" } },
      habits: {
        o: {
          done: "integer",
          total: "integer",
          completed: "string[]",
          missed: "string[]",
        },
      },
      tasks: {
        o: {
          scheduled: "integer",
          scheduledDone: "integer",
          completed: {
            o: {
              title: "string",
              at: "string",
              late: "boolean",
              wasScheduled: "boolean",
            },
            list: true,
          },
          missed: { o: { title: "string", at: "string" }, list: true },
          dismissed: "string[]",
        },
      },
      study: {
        o: {
          minutes: "number",
          sessions: { o: { title: "string", minutes: "number" }, list: true },
        },
      },
      lived: {
        o: { activity: "string", from: "string", to: "string|null" },
        list: true,
      },
    },
  },

  VsYesterday: {
    doc: "Today against yesterday. Every delta is today minus yesterday, so negative means worse.",
    fields: {
      habitsCompleted: {
        o: { today: "number", yesterday: "number", delta: "number" },
      },
      xpEarned: { o: { today: "number", yesterday: "number", delta: "number" } },
      studyMinutes: {
        o: { today: "number", yesterday: "number", delta: "number" },
      },
      sleepScore: {
        o: {
          today: "number|null",
          yesterday: "number|null",
          delta: "number|null",
        },
      },
      efficiency: {
        o: { today: "number", yesterday: "number", delta: "number" },
      },
    },
  },

  Pulse: {
    fields: {
      pulse: { e: ["Improving", "Stable", "Recovering", "Drifting"] },
      explanation: "string",
    },
  },

  Workload: {
    brief: "backlog has no time on it at all: inventory, not a plan for today.",
    doc: "Open work split by the question it answers, rather than one flat list. `backlog` is inventory with no time on it at all — reading it as today's plan is how 'today' grows to seventeen things that are not due.",
    fields: {
      lifeDay: "LifeDay",
      due: "Task[]",
      upcoming: "Task[]",
      missed: "Task[]",
      backlog: "Task[]",
      hidden: "Task[]",
      counts: {
        o: {
          due: "integer",
          upcoming: "integer",
          missed: "integer",
          backlog: "integer",
          hidden: "integer",
        },
      },
      story: "string",
    },
  },

  RangeSummary: {
    brief: "Up to 90 days in one call.",
    doc: "A window of up to 90 days in one call, with a story naming which habits are holding and which are slipping.",
    fields: {
      from: "string",
      to: "string",
      days: "integer",
      story: "string",
      totals: {
        o: {
          xp: "number",
          xpTarget: "number",
          habitsCompleted: "integer",
          studyMinutes: "number",
          tasksCompleted: "integer",
          tasksScheduled: "integer",
        },
      },
      habitRates: {
        o: {
          name: "string",
          done: "integer",
          days: "integer",
          ratePct: "number",
        },
        list: true,
      },
      daily: {
        o: {
          date: "string",
          xp: "number",
          efficiencyPct: "number",
          habits: "string",
        },
        list: true,
      },
    },
  },

  HistoryHit: {
    brief: "One free-text match; kind is task:<kind>, study or habit.",
    doc: "One free-text match. `kind` is `task:<kind>`, `study` or `habit`.",
    fields: {
      kind: "string",
      title: "string",
      at: "string|null",
      status: "string",
    },
  },

  XpModel: {
    brief: "This instance's live XP numbers; the model itself is in the skill.",
    doc: "The live numbers behind the XP pool. The model itself — how the pool is sliced, what the multipliers do — is in the Life OS skill, not here.",
    fields: {
      dailyXpTarget: "number",
      growthStyle: { e: ["sprout", "orb"] },
      baseMultipliers: "json",
      activeHabitCount: "integer",
      totalWeight: "number",
      shares: {
        o: {
          id: "string",
          name: "string",
          xpWeight: "number",
          baseXp: "number",
          extraXp: "number",
        },
        list: true,
      },
    },
  },

  Capabilities: {
    brief: "The closed sets this instance accepts.",
    doc: "The closed sets this instance accepts, read from the code rather than written down. Procedure and syntax live in the skill.",
    fields: {
      name: "string",
      version: "string",
      maxPinnedTasks: "integer",
      taskKinds: "string[]",
      activityTags: "string[]",
      repeatRules: "string[]",
      webhookEvents: "string[]",
      goalMetrics: "string[]",
      goalConditionOps: "string[]",
      goalWindows: "string[]",
      celebrationThemes: "string[]",
      notificationSounds: "string[]",
      scheduleRule: "string",
      tools: "string[]",
      applyOps: "string[]",
      queryEntities: "string[]",
    },
  },

  BackupFile: {
    fields: {
      file: "string",
      path: "string",
      bytes: "integer",
      createdAt: "string",
    },
  },

  Celebration: {
    brief: "Met, but the user has not watched the animation, so the goal is not finished.",
    doc: "A goal whose condition is true but whose animation the user has not watched. The goal is not finished until they have.",
    fields: {
      id: "string",
      title: "string",
      conditionMetAt: "string|null",
      note: "string",
    },
  },

  ToolCall: {
    brief: "One inner call_tool, logged because a script hides the steps inside it.",
    doc: "One inner call_tool, logged because a script collapses many operations into a single visible step. The lost visibility is what this path trades away, so the log is not optional.",
    fields: {
      seq: "integer",
      name: "string",
      args: "json",
      ok: "boolean",
      ms: "number",
      bytes: "integer",
      "error?": "string",
    },
  },

  OpResult: {
    brief: "index is the operation's position in ops.",
    doc: "What one operation in a lifeos_apply batch did. `index` is its position in `ops`.",
    fields: {
      index: "integer",
      op: "string",
      ok: "boolean",
      "id?": "string",
      "title?": "string",
      "result?": "json",
      "error?": "string",
    },
  },
};

/* --------------------------------------------------------------- compiling */

interface Parsed {
  base: string;
  list: boolean;
  nullable: boolean;
}

function parseLeaf(spec: string): Parsed {
  let rest = spec;
  let nullable = false;
  if (rest.endsWith("|null")) {
    nullable = true;
    rest = rest.slice(0, -"|null".length);
  }
  let list = false;
  if (rest.endsWith("[]")) {
    list = true;
    rest = rest.slice(0, -2);
  }
  // `Task[]|null` and `Task|null[]` both reach here; the first is the one the
  // table uses, and stripping in this order is what makes it mean that.
  if (rest.endsWith("|null")) {
    nullable = true;
    rest = rest.slice(0, -"|null".length);
  }
  return { base: rest, list, nullable };
}

const PRIMITIVE_JSON: Record<string, Record<string, unknown>> = {
  string: { type: "string" },
  number: { type: "number" },
  integer: { type: "integer" },
  boolean: { type: "boolean" },
  // Deliberately unconstrained: `{}` is the JSON Schema for "any value", and a
  // free-form bag is exactly what `meta` and a goal `condition` are.
  json: {},
  unknown: {},
};

const PRIMITIVE_TS: Record<string, string> = {
  string: "string",
  number: "number",
  integer: "number",
  boolean: "boolean",
  json: "unknown",
  unknown: "unknown",
};

/** Strip the optional marker off a key. */
export function splitKey(key: string): { name: string; optional: boolean } {
  return key.endsWith("?")
    ? { name: key.slice(0, -1), optional: true }
    : { name: key, optional: false };
}

function nullableJson(
  inner: Record<string, unknown>,
): Record<string, unknown> {
  if (typeof inner.type === "string") {
    return { ...inner, type: [inner.type, "null"] };
  }
  // `{}` means "any value"; adding a type to it would narrow it instead.
  return { anyOf: [inner, { type: "null" }] };
}

/**
 * A reference to a named shape, in the JSON Schema.
 *
 * **Named, not expanded**, and this is the decision that paid for the whole
 * exercise. Expanded, with `$defs`, the five `outputSchema` blocks came to
 * 25,504 characters — because `Task`'s forty-three fields were written out in
 * `lifeos_day`, again in `lifeos_do`, and a third time in the TypeScript
 * declaration inside `lifeos_execute`'s description. Three encodings of one
 * truth, and the total was *larger* than the fifty-six tools it replaced.
 *
 * So the field-by-field detail is written exactly once, in the stub, where the
 * evidence says it earns its keep: a model writing a script against precise
 * return shapes does far better than one guessing at property names. Here it
 * is a pointer — the key is there, its type is there, array or object is
 * there, which is what a client validating a reply actually uses, and
 * `additionalProperties` was always going to be open anyway.
 *
 * A pointer also does not recurse, which is why `GoalTier` and `Visibility` no
 * longer appear in any schema: they were only ever reachable through `Goal`
 * and `Task`.
 */
function referenceJson(name: string): Record<string, unknown> {
  const shape = SHAPES[name];
  const brief = shape?.brief ? ` ${shape.brief}` : "";
  return {
    type: "object",
    // Terse because it repeats: twenty-two references across the five tools,
    // so every word here is paid for twenty-two times.
    description: `${name}.${brief} Fields: see interface ${name} in lifeos_execute.`,
    additionalProperties: true,
  };
}

/** One field's JSON Schema. */
export function specToJsonSchema(spec: Spec): Record<string, unknown> {
  if (isEnum(spec)) {
    const inner: Record<string, unknown> = {
      type: "string",
      enum: [...spec.e],
    };
    const one = spec.nullable ? nullableJson(inner) : inner;
    return spec.list ? { type: "array", items: one } : one;
  }

  if (isInline(spec)) {
    const inner = objectJsonSchema(spec.o);
    const one = spec.nullable ? nullableJson(inner) : inner;
    return spec.list ? { type: "array", items: one } : one;
  }

  const { base, list, nullable } = parseLeaf(spec);
  const primitive = PRIMITIVE_JSON[base];
  if (primitive === undefined && !SHAPES[base]) {
    throw new Error(`Unknown shape referenced in the MCP schema table: ${base}`);
  }
  const inner =
    primitive === undefined ? referenceJson(base) : { ...primitive };
  const one = nullable ? nullableJson(inner) : inner;
  return list ? { type: "array", items: one } : one;
}

function objectJsonSchema(
  fields: Record<string, Spec>,
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, spec] of Object.entries(fields)) {
    const { name, optional } = splitKey(key);
    properties[name] = specToJsonSchema(spec);
    if (!optional) required.push(name);
  }
  return {
    type: "object",
    properties,
    ...(required.length ? { required } : {}),
    /*
     * Open on purpose. A client that validates our replies against this schema
     * must not start failing them because a service grew a field; the brief
     * for `outputSchema` is "here is what you can count on", not "here is
     * everything there will ever be".
     */
    additionalProperties: true,
  };
}

/** A tool's `outputSchema`: its own keys, with named shapes as pointers. */
export function outputSchema(
  fields: Record<string, Spec>,
): Record<string, unknown> {
  return objectJsonSchema(fields);
}

/**
 * Every named shape a spec reaches, transitively.
 *
 * The JSON Schema no longer carries `$ref`s to walk, so this walks the spec
 * table itself. Transitive matters: a tool returning a `Goal` means the stub
 * also has to declare `GoalTier`, which nothing mentions by name.
 */
export function collectShapes(spec: Spec, into: Set<string>): void {
  if (isEnum(spec)) return;
  if (isInline(spec)) {
    for (const field of Object.values(spec.o)) collectShapes(field, into);
    return;
  }
  const { base } = parseLeaf(spec);
  if (PRIMITIVE_JSON[base] !== undefined) return;
  const shape = SHAPES[base];
  if (!shape) {
    throw new Error(`Unknown shape referenced in the MCP schema table: ${base}`);
  }
  if (into.has(base)) return;
  into.add(base);
  for (const field of Object.values(shape.fields)) collectShapes(field, into);
}

/* --------------------------------------------------- TypeScript generation */

/** One field's TypeScript type. */
export function specToTypeScript(spec: Spec, indent = ""): string {
  if (isEnum(spec)) {
    const one = spec.e.map((v) => JSON.stringify(v)).join(" | ");
    const nullable = spec.nullable ? `${one} | null` : one;
    return spec.list ? `(${nullable})[]` : nullable;
  }

  if (isInline(spec)) {
    const body = inlineTypeScript(spec.o, `${indent}  `);
    const nullable = spec.nullable ? `${body} | null` : body;
    return spec.list ? `${body}[]` : nullable;
  }

  const { base, list, nullable } = parseLeaf(spec);
  const name = PRIMITIVE_TS[base] ?? base;
  const one = list ? `${name}[]` : name;
  return nullable ? `${one} | null` : one;
}

function inlineTypeScript(
  fields: Record<string, Spec>,
  indent: string,
): string {
  const lines = Object.entries(fields).map(([key, spec]) => {
    const { name, optional } = splitKey(key);
    return `${indent}${name}${optional ? "?" : ""}: ${specToTypeScript(spec, indent)};`;
  });
  return `{\n${lines.join("\n")}\n${indent.slice(2)}}`;
}

/**
 * One named shape as a TypeScript interface.
 *
 * The short `brief` rather than the full `doc`, and that is a budget decision
 * taken with the numbers in front of me. The long notes say things worth
 * saying — the life-day boundary, that `backlog` is inventory and not a plan —
 * but they say them again: every one of those rules is already in the
 * description of the tool that returns the shape, and the critical half is in
 * `brief`, which the JSON Schema carries. Spending four thousand characters of
 * `tools/list` on a third copy is what pushed this table past the fifty-six
 * tools it replaced. Fields are what the declaration is for, and no field was
 * dropped to make room.
 */
export function shapeToTypeScript(name: string, shape: Shape): string {
  const note = shape.brief ?? shape.doc;
  const doc = note ? `${wrapDoc(note)}\n` : "";
  const lines = Object.entries(shape.fields).map(([key, spec]) => {
    const { name: field, optional } = splitKey(key);
    return `  ${field}${optional ? "?" : ""}: ${specToTypeScript(spec, "  ")};`;
  });
  return `${doc}interface ${name} {\n${lines.join("\n")}\n}`;
}

/** A `/** … *\/` block, hard-wrapped so the stub reads as source, not as a wall. */
export function wrapDoc(text: string, width = 76): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length === 1
    ? `/** ${lines[0]} */`
    : `/**\n${lines.map((l) => ` * ${l}`).join("\n")}\n */`;
}
