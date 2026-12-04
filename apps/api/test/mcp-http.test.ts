import { strict as assert } from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

/**
 * MCP over HTTP, and the five tools behind it.
 *
 * The tools were stdio-only, which silently required the agent to share a
 * filesystem with the database. An agent in a container or on another host had
 * no way in and fell back to REST — the apps' surface, shaped for a screen.
 *
 * What these cover is the wiring and the contract rather than every service:
 * that the endpoint is behind the same token, that it speaks the handshake,
 * that the surface is five tools and not fifty-six, that each one reaches a
 * real service, that a refused batch writes nothing, and that an agent on a
 * retired name is told where it went. The services have their own tests.
 */

let dir: string;
let app: { fetch: (req: Request) => Response | Promise<Response> };

const TOKEN = "lifeos_test_token_for_the_mcp_endpoint_000001";
const URL_ = "http://localhost/mcp";

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeos-mcp-"));
  process.env.DATABASE_PATH = path.join(dir, "mcp.db");
  /*
   * Set before the API's env module is imported. It captures whether the token
   * came from the environment, and only writes one back to `.env` when it did
   * not — so a test that forgets this rewrites the developer's real token.
   */
  process.env.API_TOKEN = TOKEN;
  process.env.TUNNEL = "off";

  const dbmod = await import("@life-os/db");
  dbmod.bootstrapDatabase(process.env.DATABASE_PATH);

  const { createApp } = await import("../src/app.js");
  app = createApp();
});

after(() => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* Windows keeps the SQLite file open; the OS will reap the temp dir */
  }
});

/** One JSON-RPC round trip, the way a remote agent would make it. */
async function rpc(
  body: unknown,
  opts: {
    token?: string | null;
    method?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const token = opts.token === undefined ? TOKEN : opts.token;
  const res = await app.fetch(
    new Request(URL_, {
      method: opts.method ?? "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.method === "GET" ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : null,
  };
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  },
};

let ids = 100;

/** Call a tool and hand back the raw JSON-RPC result. */
async function callRaw(name: string, args: Record<string, unknown> = {}) {
  const res = await rpc({
    jsonrpc: "2.0",
    id: ++ids,
    method: "tools/call",
    params: { name, arguments: args },
  });
  assert.equal(res.status, 200, `${name} answered ${res.status}`);
  return res.body?.result as {
    content: { type: string; text: string }[];
    structuredContent?: Record<string, unknown>;
    resultType?: string;
    isError?: boolean;
  };
}

/** Call a tool and parse its payload, asserting it did not error. */
async function callTool(name: string, args: Record<string, unknown> = {}) {
  const result = await callRaw(name, args);
  assert.notEqual(
    result.isError,
    true,
    `${name} failed: ${result.content?.[0]?.text}`,
  );
  return JSON.parse(result.content[0]!.text) as any;
}

/** Call a tool expecting it to refuse, and hand back the message. */
async function callExpectingError(
  name: string,
  args: Record<string, unknown> = {},
) {
  const result = await callRaw(name, args);
  assert.equal(result.isError, true, `${name} was meant to refuse`);
  return result.content[0]!.text;
}

/* ------------------------------------------------------------- the endpoint */

describe("the endpoint", () => {
  it("needs the same token as everything else", async () => {
    const anon = await rpc(INITIALIZE, { token: null });
    assert.equal(anon.status, 401);
  });

  it("refuses a wrong token", async () => {
    const wrong = await rpc(INITIALIZE, { token: "lifeos_not_it" });
    assert.equal(wrong.status, 401);
  });

  it("answers GET with 405 rather than holding a stream open", async () => {
    /*
     * GET is how a client asks for a server-initiated SSE stream. Life OS never
     * pushes anything, so accepting it would mean keeping an open connection
     * and a keep-alive timer per agent to carry messages that do not exist. The
     * spec allows 405 — and 2026-07-28 removed the GET stream outright — so
     * clients fall back to POST.
     */
    const got = await rpc(null, { method: "GET" });
    assert.equal(got.status, 405);
  });

  it("is not behind the dashboard's protocol negotiation", async () => {
    /*
     * `/api/v1` rejects a client that does not send X-LifeOS-Protocol, because
     * the dashboard payload changed shape. An MCP client has never heard of
     * that header and would get a 426 for every call, so `/mcp` is mounted
     * outside it — this request deliberately sends no such header.
     */
    const hello = await rpc(INITIALIZE);
    assert.equal(hello.status, 200);
    assert.equal(hello.body?.result?.serverInfo?.name, "life-os");
  });

  it("refuses a request whose Mcp-Method contradicts its body", async () => {
    /*
     * The header is what a gateway routes and authorises on. If a server that
     * parses the body let the two disagree, the header would become a place to
     * lie: claim `tools/list` to get past a proxy that only allows reads, and
     * send `tools/call` underneath.
     */
    const lying = await rpc(
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "lifeos_day" } },
      { headers: { "Mcp-Method": "tools/list" } },
    );
    assert.equal(lying.status, 400);
    assert.equal(lying.body?.error?.code, -32020);
  });

  it("refuses a request whose Mcp-Name contradicts its body", async () => {
    const lying = await rpc(
      {
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "lifeos_apply", arguments: {} },
      },
      { headers: { "Mcp-Name": "lifeos_query" } },
    );
    assert.equal(lying.status, 400);
    assert.equal(lying.body?.error?.code, -32020);
  });

  it("accepts the headers when they agree, including the base64 form", async () => {
    const honest = await rpc(
      {
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "lifeos_day", arguments: { sections: ["pulse"] } },
      },
      {
        headers: {
          "Mcp-Method": "tools/call",
          "Mcp-Name": `=?base64?${Buffer.from("lifeos_day").toString("base64")}?=`,
        },
      },
    );
    assert.equal(honest.status, 200);
  });

  it("does not require the headers, because no current client sends them", async () => {
    // They are mandatory for a client on 2026-07-28; the SDK here negotiates
    // 2025-11-25 at newest. Demanding them would 400 every real caller.
    const bare = await rpc({ jsonrpc: "2.0", id: 10, method: "tools/list" });
    assert.equal(bare.status, 200);
  });
});

/* --------------------------------------------------------------- the surface */

/** What this server published before the collapse. The historical record. */
const RETIRED_56 = [
  "lifeos_get_day",
  "lifeos_get_range",
  "lifeos_search_history",
  "lifeos_bulk_create_tasks",
  "lifeos_get_agenda",
  "lifeos_list_habits",
  "lifeos_create_habit",
  "lifeos_update_habit",
  "lifeos_delete_habit",
  "lifeos_complete_habit",
  "lifeos_set_habit_theme",
  "lifeos_get_today",
  "lifeos_get_vs_yesterday",
  "lifeos_get_pulse",
  "lifeos_log_study",
  "lifeos_inject_quest",
  "lifeos_update_xp_rules",
  "lifeos_get_xp_model",
  "lifeos_rebalance_xp",
  "lifeos_create_achievement",
  "lifeos_list_achievements",
  "lifeos_update_settings",
  "lifeos_get_settings",
  "lifeos_get_capabilities",
  "lifeos_setup_instance",
  "lifeos_list_properties",
  "lifeos_define_property",
  "lifeos_set_property",
  "lifeos_increment_property",
  "lifeos_delete_property",
  "lifeos_get_goal_syntax",
  "lifeos_list_goals",
  "lifeos_create_goal",
  "lifeos_update_goal",
  "lifeos_delete_goal",
  "lifeos_evaluate_goals",
  "lifeos_list_tasks",
  "lifeos_get_workload",
  "lifeos_bulk_dismiss_tasks",
  "lifeos_current_tasks",
  "lifeos_due_tasks",
  "lifeos_create_task",
  "lifeos_update_task",
  "lifeos_complete_task",
  "lifeos_dismiss_task",
  "lifeos_delete_task",
  "lifeos_mark_task_notified",
  "lifeos_list_webhook_targets",
  "lifeos_add_webhook_target",
  "lifeos_update_webhook_target",
  "lifeos_delete_webhook_target",
  "lifeos_test_webhook_target",
  "lifeos_list_webhook_deliveries",
  "lifeos_backup_now",
  "lifeos_list_backups",
  "lifeos_export_json",
];

const FIVE = [
  "lifeos_day",
  "lifeos_do",
  "lifeos_query",
  "lifeos_apply",
  "lifeos_execute",
];

describe("the surface", () => {
  it("is five tools, in a fixed order", async () => {
    const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const names: string[] = (list.body?.result?.tools ?? []).map(
      (t: { name: string }) => t.name,
    );
    /*
     * Order, not just membership. `tools/list` is cacheable and clients key
     * prompt caches on the exact bytes, so reordering the table is a cache
     * flush for every connected agent.
     */
    assert.deepEqual(names, FIVE);
  });

  it("gives every tool an outputSchema and a first line worth grepping", async () => {
    const list = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const tools = list.body?.result?.tools as {
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
      outputSchema?: Record<string, unknown>;
    }[];
    for (const tool of tools) {
      assert.ok(tool.outputSchema, `${tool.name} has no outputSchema`);
      assert.equal(
        (tool.outputSchema as { type: string }).type,
        "object",
        `${tool.name}'s outputSchema must describe an object`,
      );
      assert.equal((tool.inputSchema as { type: string }).type, "object");
      const first = tool.description.split("\n")[0]!;
      assert.ok(
        first.length > 40,
        `${tool.name}'s first line is what discovery greps and it is too thin`,
      );
    }
  });

  it("carries the 2026-07-28 result fields on tools/list", async () => {
    const list = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/list" });
    const result = list.body?.result;
    assert.equal(result.resultType, "complete");
    assert.equal(typeof result.ttlMs, "number");
    assert.ok(result.ttlMs >= 0);
    // The list is generated from immutable tables and is byte-identical for
    // every caller, so it carries no user-specific data.
    assert.equal(result.cacheScope, "public");
  });

  it("carries resultType on a tool call, and on a failed one", async () => {
    const ok = await callRaw("lifeos_day", { sections: ["pulse"] });
    assert.equal(ok.resultType, "complete");
    const bad = await callRaw("lifeos_query", { entity: "nonsense" });
    assert.equal(bad.isError, true);
    // The request finished; a refusal is its answer, so it is still complete.
    assert.equal(bad.resultType, "complete");
  });

  it("sends the structured payload and the text payload", async () => {
    /*
     * Both, deliberately. `structuredContent` is what the outputSchema
     * describes; the text block stays because client support for the former
     * is not reliable enough to depend on, and a client that ignores it would
     * otherwise read an empty result.
     */
    const result = await callRaw("lifeos_query", { entity: "capabilities" });
    assert.ok(result.structuredContent, "no structuredContent");
    assert.equal(result.structuredContent!.entity, "capabilities");
    assert.deepEqual(
      JSON.parse(result.content[0]!.text),
      result.structuredContent,
      "the two payloads must be the same data",
    );
  });

  it("keeps the detail out of the descriptions, where it would be unconditional", async () => {
    /*
     * The failure this guards against is the one that already happened once:
     * the complete type declarations sat inside `lifeos_execute`'s
     * description, and every client paid eleven thousand characters for them
     * on every cold prompt whether or not it ever ran a script. The detail now
     * lives in `docs/skills/life-os/references/<tool>.md`, one file per tool,
     * read by name when something needs it.
     *
     * No budget here on purpose — a page can be as long as the tool deserves.
     * What must not come back is detail that nobody asked for.
     */
    const list = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/list" });
    const tools = list.body?.result?.tools as { name: string; description: string }[];

    for (const tool of tools) {
      assert.ok(
        !/^interface \w+ \{/m.test(tool.description),
        `${tool.name}'s description has interface declarations in it again`,
      );
      assert.ok(
        !tool.description.includes("declare function"),
        `${tool.name}'s description has the sandbox stub in it again`,
      );
      // The parameters stay — an agent must be able to make a correct call
      // without fetching anything — but they live in the schema, not in prose.
      assert.ok(
        tool.description.includes("docs/skills/life-os/references/"),
        `${tool.name}'s description does not say where its detail is`,
      );
    }
  });
});

/* -------------------------------------------------------------- retired names */

describe("the names that went away", () => {
  it("has an entry for every one of the fifty-six", async () => {
    const { RETIRED_TOOLS } = await import("../src/mcp/retired.js");
    const missing = RETIRED_56.filter((name) => !RETIRED_TOOLS[name]);
    assert.deepEqual(
      missing,
      [],
      "an agent calling these learns nothing about where they went",
    );
    assert.equal(
      Object.keys(RETIRED_TOOLS).length,
      RETIRED_56.length,
      "the map has entries for names this server never published",
    );
  });

  it("only ever points at a tool that exists", async () => {
    const { RETIRED_TOOLS } = await import("../src/mcp/retired.js");
    for (const [old, moved] of Object.entries(RETIRED_TOOLS)) {
      assert.ok(
        FIVE.includes(moved.tool),
        `${old} points at ${moved.tool}, which is not a tool`,
      );
    }
  });

  it("keeps them out of tools/list, so they cost nothing", async () => {
    const list = await rpc({ jsonrpc: "2.0", id: 6, method: "tools/list" });
    const names: string[] = (list.body?.result?.tools ?? []).map(
      (t: { name: string }) => t.name,
    );
    for (const old of RETIRED_56) {
      assert.ok(!names.includes(old), `${old} is still advertised`);
    }
  });

  it("tells a caller on an old name what to call instead", async () => {
    const message = await callExpectingError("lifeos_complete_habit", {
      id: "whatever",
    });
    // The error alone has to be enough to make the call again correctly.
    assert.match(message, /lifeos_complete_habit` was retired in 1\.0\.0/);
    assert.match(message, /lifeos_do/);
    assert.match(message, /"action": "complete"/);
    assert.match(message, /"kind": "habit"/);
  });

  it("answers every retired name with its replacement", async () => {
    for (const old of RETIRED_56) {
      const message = await callExpectingError(old, {});
      assert.match(message, /was retired in/, `${old} gave: ${message}`);
      assert.ok(
        FIVE.some((name) => message.includes(name)),
        `${old}'s message names no replacement: ${message}`,
      );
    }
  });

  it("offers the five when the name is just wrong", async () => {
    const message = await callExpectingError("lifeos_no_such_tool");
    assert.match(message, /Unknown tool/);
    assert.match(message, /lifeos_query/);
  });
});

/* ------------------------------------------------------------------ lifeos_day */

describe("lifeos_day", () => {
  it("answers the whole day in one call", async () => {
    const day = await callTool("lifeos_day");
    assert.match(day.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(typeof day.story, "string");
    // One call has to cover what five tools used to: the summary, the
    // schedule, the pulse and the comparison with yesterday.
    assert.ok(day.summary, "no summary");
    assert.ok(Array.isArray(day.agenda), "no agenda");
    assert.ok(day.pulse?.pulse, "no pulse");
    assert.ok(day.vsYesterday?.xpEarned, "no vsYesterday");
    assert.ok(Array.isArray(day.habits), "no habits");
    assert.ok(Array.isArray(day.tasks?.current), "no current tasks");
    assert.match(day.lifeDay.lifeDay, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(day.lifeDay.timezone, "the life-day must report its zone");
  });

  it("trims to the sections asked for", async () => {
    const day = await callTool("lifeos_day", { sections: ["pulse"] });
    assert.ok(day.pulse);
    assert.equal(day.summary, undefined);
    assert.equal(day.agenda, undefined);
  });

  it("still reaches the whole front-page payload", async () => {
    // `lifeos_get_today` was the full dashboard, and no capability was lost.
    const day = await callTool("lifeos_day", { sections: ["dashboard"] });
    assert.ok(day.dashboard, "no dashboard");
    assert.ok(Array.isArray(day.dashboard.agenda));
    assert.ok(day.dashboard.progress, "the dashboard carries progress");
  });

  it("leaves out the now-only parts of a day that has ended, and says why", async () => {
    const day = await callTool("lifeos_day", {
      date: "2001-01-01",
      sections: ["summary", "pulse", "vsYesterday"],
    });
    assert.equal(day.date, "2001-01-01");
    assert.ok(day.summary, "a past day is answered from the summary");
    assert.equal(day.pulse, undefined);
    assert.equal(day.vsYesterday, undefined);
    assert.match(day.note, /pulse/);
  });
});

/* ------------------------------------------------------------------- lifeos_do */

describe("lifeos_do", () => {
  it("completes a task found by name, not just by id", async () => {
    await callTool("lifeos_apply", {
      ops: [{ op: "task.create", title: "Water the fern" }],
    });
    const done = await callTool("lifeos_do", {
      action: "complete",
      kind: "task",
      name: "water the fern",
    });
    assert.equal(done.ok, true);
    assert.equal(done.title, "Water the fern");
    assert.equal(done.task.status, "done");
  });

  it("refuses an ambiguous name instead of guessing", async () => {
    /*
     * Never a guess: completing the wrong task spends the user's XP on it and
     * tells them they did something they did not do.
     */
    await callTool("lifeos_apply", {
      ops: [
        { op: "task.create", title: "Review chapter one" },
        { op: "task.create", title: "Review chapter two" },
      ],
    });
    const message = await callExpectingError("lifeos_do", {
      action: "complete",
      kind: "task",
      name: "Review chapter",
    });
    assert.match(message, /matches 2 tasks/);
    assert.match(message, /Review chapter one/);
    assert.match(message, /Review chapter two/);
  });

  it("says a task is already done rather than that it does not exist", async () => {
    const message = await callExpectingError("lifeos_do", {
      action: "complete",
      kind: "task",
      name: "Water the fern",
    });
    assert.match(message, /already done/);
  });

  it("demands a kind for complete, because the two nouns pay different XP", async () => {
    const message = await callExpectingError("lifeos_do", {
      action: "complete",
      name: "whatever",
    });
    assert.match(message, /needs `kind`/);
  });

  it("completes a habit and awards XP", async () => {
    await callTool("lifeos_apply", {
      ops: [{ op: "habit.create", name: "Ten minutes of piano", emoji: "🎹" }],
    });
    const habits = await callTool("lifeos_query", { entity: "habits" });
    const target = habits.result.find(
      (h: any) => h.name === "Ten minutes of piano",
    );
    assert.ok(target, "the habit that was just created is not in the listing");
    assert.equal(target.completedToday, false);
    const done = await callTool("lifeos_do", {
      action: "complete",
      kind: "habit",
      id: target.id,
    });
    assert.equal(done.ok, true);
    assert.ok(done.xpAwarded >= 0);
    assert.equal(done.habit.completedToday, true);
  });

  it("logs study and returns the session", async () => {
    const logged = await callTool("lifeos_do", {
      action: "log_study",
      title: "Topology, chapter 3",
      durationMinutes: 45,
      qualityFlag: "feynman",
    });
    assert.equal(logged.study.title, "Topology, chapter 3");
    assert.equal(logged.study.durationMinutes, 45);
    assert.ok(logged.xpAwarded > 0, "feynman pays a multiplier");
  });

  it("dismisses without completing, and marks a reminder fired", async () => {
    const made = await callTool("lifeos_apply", {
      ops: [{ op: "task.create", title: "Something to put away" }],
    });
    const id = made.results[0].id;
    const notified = await callTool("lifeos_do", {
      action: "mark_notified",
      id,
    });
    assert.ok(notified.task.notifiedAt, "notifiedAt was not set");
    const gone = await callTool("lifeos_do", { action: "dismiss", id });
    assert.equal(gone.task.status, "dismissed");
  });
});

/* ---------------------------------------------------------------- lifeos_query */

describe("lifeos_query", () => {
  it("reads every entity it advertises", async () => {
    const { QUERY_ENTITIES } = await import("../src/mcp/tools.js");
    for (const entity of QUERY_ENTITIES) {
      const args: Record<string, unknown> = { entity };
      if (entity === "history") args.query = "chapter";
      const answer = await callTool("lifeos_query", args);
      assert.equal(answer.entity, entity);
      assert.notEqual(answer.result, undefined, `${entity} returned nothing`);
    }
  });

  it("lists hidden tasks by default and leaves them out of the visible scope", async () => {
    /*
     * The whole failure in one call: an agent writes next week's schedule, then
     * lists tasks to check, finds nothing, and concludes the writes failed.
     */
    const soon = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
    const made = await callTool("lifeos_apply", {
      ops: [{ op: "task.create", title: "Scheduled for later", showAt: soon }],
    });
    assert.equal(made.results[0].result.visibility.state, "hidden_until_show_at");

    const all = await callTool("lifeos_query", {
      entity: "tasks",
      status: "active",
    });
    assert.ok(
      all.result.some((t: any) => t.title === "Scheduled for later"),
      "the hidden task must be in the default listing",
    );
    const visible = await callTool("lifeos_query", {
      entity: "tasks",
      status: "active",
      scope: "visible",
    });
    assert.ok(
      !visible.result.some((t: any) => t.title === "Scheduled for later"),
      "and out of the visible-only one",
    );
  });

  it("splits open work rather than returning one flat list", async () => {
    await callTool("lifeos_apply", {
      ops: [{ op: "task.create", title: "Untimed inventory item" }],
    });
    const w = (await callTool("lifeos_query", { entity: "workload" })).result;
    assert.ok(
      w.backlog.some((t: any) => t.title === "Untimed inventory item"),
      "something with no time is backlog, not today's plan",
    );
    assert.ok(!w.due.some((t: any) => t.title === "Untimed inventory item"));
    assert.match(w.lifeDay.lifeDay, /^\d{4}-\d{2}-\d{2}$/);
  });

  it("leaves the data-URI pictures out until asked", async () => {
    const data = `data:image/png;base64,${"A".repeat(400)}`;
    await callTool("lifeos_apply", {
      ops: [{ op: "task.create", title: "A card with a picture", imageData: data }],
    });

    const lean = await callTool("lifeos_query", { entity: "tasks" });
    const leanRow = lean.result.find((t: any) => t.title === "A card with a picture");
    assert.equal(leanRow.imageData, undefined, "the picture must not be here");
    assert.equal(leanRow.artOmitted, true, "and the row must say it had one");

    const full = await callTool("lifeos_query", {
      entity: "tasks",
      includeArt: true,
    });
    const fullRow = full.result.find((t: any) => t.title === "A card with a picture");
    assert.equal(fullRow.imageData, data);
  });

  it("carries every closed set a caller has to write against", async () => {
    /*
     * `lifeos_get_goal_syntax` was a tool and is now a section of the skill,
     * which is right for the prose — but the vocabularies are not prose. A
     * model that has not loaded the skill still has to be able to write a
     * condition, and that needs the comparison operators and the windows, not
     * just the metric names.
     */
    const caps = (await callTool("lifeos_query", { entity: "capabilities" }))
      .result;
    for (const key of [
      "taskKinds",
      "repeatRules",
      "webhookEvents",
      "goalMetrics",
      "goalConditionOps",
      "goalWindows",
      "celebrationThemes",
      "applyOps",
      "queryEntities",
      "tools",
    ]) {
      assert.ok(
        Array.isArray(caps[key]) && caps[key].length > 0,
        `capabilities is missing ${key}`,
      );
    }
    assert.ok(caps.goalConditionOps.includes(">="));
    assert.ok(caps.goalWindows.includes("30d"));
    assert.equal(caps.applyOps.length, 26);
    assert.deepEqual(caps.tools, FIVE);
  });

  it("serves a tool's reference page to an agent with no filesystem", async () => {
      /*
       * The pages are files, and that is the main path: an agent with the
       * clone opens `references/lifeos_apply.md`. One behind an MCP gateway
       * has no filesystem and no shell, and would otherwise be stranded with a
       * pointer it cannot follow — so the same bytes come back over the wire.
       */
      const page = await callTool("lifeos_query", {
        entity: "reference",
        tool: "lifeos_apply",
      });
      assert.equal(page.result.tool, "lifeos_apply");
      assert.equal(page.result.path, "docs/skills/life-os/references/lifeos_apply.md");
      assert.match(page.result.url, /^https:\/\/raw\.githubusercontent\.com\//);
      assert.ok(page.result.markdown.startsWith("# `lifeos_apply`"));
      assert.match(page.result.markdown, /^## Parameters$/m);
      assert.match(page.result.markdown, /task\.bulk_dismiss/);

      // Without `tool` it says what there is rather than returning all five.
      const index = await callTool("lifeos_query", { entity: "reference" });
      assert.deepEqual(index.result.tools, [
        "lifeos_day",
        "lifeos_do",
        "lifeos_query",
        "lifeos_apply",
        "lifeos_execute",
      ]);
      assert.equal(index.result.markdown, undefined, "the whole set is not the default");

      const message = await callExpectingError("lifeos_query", {
        entity: "reference",
        tool: "lifeos_nope",
      });
      assert.match(message, /No reference page/);
      assert.match(message, /lifeos_execute/);
  });

  it("refuses an entity it does not have, and lists the ones it does", async () => {
    const message = await callExpectingError("lifeos_query", { entity: "wishes" });
    assert.match(message, /Unknown entity/);
    assert.match(message, /workload/);
  });
});

/* ---------------------------------------------------------------- lifeos_apply */

describe("lifeos_apply", () => {
  it("applies a batch of different operations in one call", async () => {
    const result = await callTool("lifeos_apply", {
      ops: [
        { op: "property.define", key: "books_read", label: "Books finished" },
        { op: "property.increment", key: "books_read", by: 3 },
        {
          op: "goal.create",
          title: "Read ten books",
          condition: { type: "property", key: "books_read", op: ">=", value: 10 },
        },
        { op: "habit.create", name: "Stretch", emoji: "🧘" },
      ],
    });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.applied, 4);
    assert.equal(result.failed, 0);
    assert.deepEqual(
      result.results.map((r: any) => r.index),
      [0, 1, 2, 3],
      "results come back in the order they were sent",
    );

    const props = await callTool("lifeos_query", {
      entity: "properties",
      key: "books_read",
    });
    assert.equal(props.result[0].value, 3);
  });

  it("writes nothing at all when one operation will not apply", async () => {
    /*
     * The promise: a batch with a bad entry at position one changes nothing,
     * rather than leaving the first thing done and the rest not. Checked
     * before any write, which is what makes the refusal total — the same
     * two-phase shape as `updateWebhookTarget`, where a refusal returns before
     * the single `db.update`.
     */
    const before = await callTool("lifeos_query", { entity: "tasks" });
    const result = await callTool("lifeos_apply", {
      ops: [
        { op: "task.create", title: "Should not survive the batch" },
        { op: "task.update", id: "no_such_task_id", title: "nope" },
        { op: "task.create", title: "Nor should this" },
      ],
    });
    assert.equal(result.ok, false);
    assert.equal(result.applied, 0);
    assert.match(result.error, /Refused the whole batch/);
    assert.match(result.error, /Nothing was written/);

    const after = await callTool("lifeos_query", { entity: "tasks" });
    assert.equal(
      after.result.length,
      before.result.length,
      "a refused batch created a task anyway",
    );
    assert.ok(
      !after.result.some((t: any) => t.title === "Should not survive the batch"),
    );
  });

  it("rolls back when an operation fails partway through the writes", async () => {
    /*
     * The case the pre-flight check cannot catch: every operation looks fine,
     * and a service refuses the third one on a rule only it knows. The
     * transaction is what makes that total too — without it the first two
     * would have landed.
     */
    const before = await callTool("lifeos_query", { entity: "tasks" });
    const soon = new Date(Date.now() + 3600_000).toISOString();
    const later = new Date(Date.now() + 7200_000).toISOString();
    const result = await callTool("lifeos_apply", {
      ops: [
        { op: "task.create", title: "First of a doomed batch" },
        { op: "task.create", title: "Second of a doomed batch" },
        // showAt after eventAt: the schedule validator refuses it, but only
        // once the service runs.
        {
          op: "task.create",
          title: "The one that breaks it",
          showAt: later,
          eventAt: soon,
        },
      ],
    });
    assert.equal(result.ok, false);
    assert.equal(result.applied, 0);
    assert.match(result.error, /Rolled back at operation 2/);
    assert.match(result.error, /nothing was written/);

    const after = await callTool("lifeos_query", { entity: "tasks" });
    assert.equal(
      after.result.length,
      before.result.length,
      "the rollback left rows behind",
    );
    assert.ok(
      !after.result.some((t: any) => t.title === "First of a doomed batch"),
      "the operation before the failure was not undone",
    );
  });

  it("lets the good entries through when asked to skip", async () => {
    // What `lifeos_bulk_create_tasks` did: one bad entry in a week's schedule
    // must not discard the other thirty.
    const result = await callTool("lifeos_apply", {
      onError: "skip",
      ops: [
        { op: "task.create", title: "Keeper one" },
        { op: "task.update", id: "still_no_such_task", title: "nope" },
        { op: "task.create", title: "Keeper two" },
      ],
    });
    assert.equal(result.ok, false);
    assert.equal(result.applied, 2);
    assert.equal(result.failed, 1);
    assert.equal(result.results[1].ok, false);
    assert.equal(result.results[1].index, 1);

    const after = await callTool("lifeos_query", { entity: "tasks" });
    assert.ok(after.result.some((t: any) => t.title === "Keeper one"));
    assert.ok(after.result.some((t: any) => t.title === "Keeper two"));
  });

  it("reports what a dry run would do without doing it", async () => {
    const before = await callTool("lifeos_query", { entity: "habits" });
    const result = await callTool("lifeos_apply", {
      dryRun: true,
      ops: [{ op: "habit.create", name: "Never actually created" }],
    });
    assert.equal(result.dryRun, true);
    assert.equal(result.applied, 0);
    const after = await callTool("lifeos_query", { entity: "habits" });
    assert.equal(after.result.length, before.result.length);
  });

  it("keeps bulk dismiss a dry run of its own until confirmed", async () => {
    const dry = await callTool("lifeos_apply", {
      ops: [{ op: "task.bulk_dismiss", untimedOnly: true }],
    });
    const report = dry.results[0].result;
    assert.equal(report.dryRun, true);
    assert.ok(report.wouldDismiss >= 1);

    // Still there, because a dry run that changed something would be a disaster.
    const after = await callTool("lifeos_query", {
      entity: "tasks",
      status: "active",
    });
    assert.ok(after.result.some((t: any) => t.title === "Untimed inventory item"));
  });

  it("refuses an operation it does not have, and lists the ones it does", async () => {
    const result = await callTool("lifeos_apply", {
      ops: [{ op: "task.annihilate", id: "x" }],
    });
    assert.equal(result.ok, false);
    assert.match(result.results[0].error, /Unknown operation/);
    assert.match(result.results[0].error, /task.bulk_dismiss/);
  });

  it("names the field a caller left out", async () => {
    const result = await callTool("lifeos_apply", {
      ops: [{ op: "property.define", key: "no_label_here" }],
    });
    assert.equal(result.ok, false);
    assert.match(result.results[0].error, /needs `label`/);
  });

  it("reaches the operations that cannot run inside a transaction", async () => {
    /*
     * A backup is `VACUUM INTO` on a second connection, which SQLite refuses
     * inside a transaction and which would block on our own write lock anyway.
     * It runs after the commit, and it still has to work.
     */
    const result = await callTool("lifeos_apply", {
      ops: [{ op: "backup.now" }],
    });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.results[0].result.ok, true);
    const backups = await callTool("lifeos_query", { entity: "backups" });
    assert.ok(backups.result.length >= 1, "no snapshot was written");
  });

  it("hands the celebration back to the caller that earned it", async () => {
    /*
     * A goal met by a write has to be reported in the same reply, or the user
     * never gets the animation. The re-check moved to once per request; the
     * payload still has to arrive.
     */
    const result = await callTool("lifeos_apply", {
      ops: [{ op: "property.increment", key: "books_read", by: 20 }],
    });
    assert.equal(result.ok, true, result.error);
    assert.ok(
      Array.isArray(result.goalsAwaitingCelebration),
      "no celebration payload",
    );
    assert.ok(
      result.goalsAwaitingCelebration.some(
        (g: any) => g.title === "Read ten books",
      ),
      "the goal that just came true is not in the payload",
    );
  });
});
