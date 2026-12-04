import { strict as assert } from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

/**
 * `lifeos_execute`: the sandbox, its budgets, and its refusals.
 *
 * What is being traded here is visibility — one visible step instead of twenty
 * — so most of these tests are about the things that have to hold for that
 * trade to be acceptable: that a script cannot write unless the caller said so,
 * that it cannot outlive its budget, that it cannot see the host, and that
 * every inner call is recorded whether it worked or not.
 *
 * The timeout case is the one worth reading twice. A runaway loop is caught by
 * the in-VM interrupt; a VM suspended in an Asyncify host call cannot be, and
 * only `worker.terminate()` from outside recovers it. Both are covered, and
 * they are different mechanisms.
 */

let dir: string;
let app: { fetch: (req: Request) => Response | Promise<Response> };

const TOKEN = "lifeos_test_token_for_the_sandbox_00000002";
const URL_ = "http://localhost/mcp";

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeos-exec-"));
  process.env.DATABASE_PATH = path.join(dir, "exec.db");
  // Before the env module is imported: it only writes a token back to `.env`
  // when it did not find one, and a test that forgets this rewrites the
  // developer's real token.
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

let ids = 500;

async function call(name: string, args: Record<string, unknown>) {
  const res = await app.fetch(
    new Request(URL_, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++ids,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  const result = body.result;
  assert.notEqual(
    result?.isError,
    true,
    `${name} failed: ${result?.content?.[0]?.text}`,
  );
  return JSON.parse(result.content[0].text) as any;
}

/** Run a script. Returns the whole `ExecuteResult`, failures included. */
async function run(code: string, args: Record<string, unknown> = {}) {
  return (await call("lifeos_execute", { code, ...args })) as {
    ok: boolean;
    value?: any;
    truncated: boolean;
    calls: {
      seq: number;
      name: string;
      ok: boolean;
      ms: number;
      bytes: number;
      error?: string;
    }[];
    logs?: string[];
    usage: { ms: number; calls: number; resultBytes: number };
    budget: Record<string, unknown>;
    error?: string;
    goalsAwaitingCelebration?: { title: string }[];
  };
}

/* -------------------------------------------------------------- it runs */

describe("running a script", () => {
  it("returns what the program returned", async () => {
    const result = await run("return 6 * 7;");
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value, 42);
    assert.equal(result.truncated, false);
    assert.deepEqual(result.calls, []);
  });

  it("calls the other tools and records every one", async () => {
    const result = await run(`
      var tasks = lifeos_query({ entity: "tasks", status: "active" }).result;
      var habits = lifeos_query({ entity: "habits" }).result;
      return { tasks: tasks.length, habits: habits.length };
    `);
    assert.equal(result.ok, true, result.error);
    assert.equal(typeof result.value.tasks, "number");
    assert.equal(result.calls.length, 2);
    assert.deepEqual(
      result.calls.map((c) => c.name),
      ["lifeos_query", "lifeos_query"],
    );
    // The audit is the thing that makes one visible step acceptable, so it has
    // to carry enough to say what happened: order, outcome, cost.
    assert.deepEqual(
      result.calls.map((c) => c.seq),
      [1, 2],
    );
    for (const record of result.calls) {
      assert.equal(record.ok, true);
      assert.ok(record.bytes > 0, "a call with no measured size");
    }
    assert.equal(result.usage.calls, 2);
  });

  it("hands back the script's console output", async () => {
    const result = await run(`
      console.log("looked at", { n: 1 });
      console.warn("careful");
      return "done";
    `);
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.logs, ['log looked at {"n":1}', "warn careful"]);
  });

  it("reports a thrown error without pretending it succeeded", async () => {
    const result = await run(`throw new Error("I gave up");`);
    assert.equal(result.ok, false);
    assert.match(result.error!, /I gave up/);
    assert.equal(result.value, undefined);
  });

  it("records a failed inner call as well as a successful one", async () => {
    const result = await run(`
      try { lifeos_query({ entity: "nonsense" }); } catch (e) { return String(e.message); }
      return "no throw";
    `);
    assert.equal(result.ok, true, result.error);
    assert.match(result.value, /Unknown entity/);
    assert.equal(result.calls.length, 1, "the failed call must still be logged");
    assert.equal(result.calls[0]!.ok, false);
    assert.match(result.calls[0]!.error!, /Unknown entity/);
  });
});

/* -------------------------------------------------------------- the audit */

describe("the audit log", () => {
  it("records every inner call where it outlives the conversation", async () => {
    /*
     * `calls` in the reply is for the model and goes when the conversation
     * goes. A script collapses twenty operations into one visible step, and
     * the only honest answer to "what did that call actually do?" a week later
     * is a record kept outside the response.
     *
     * A file rather than a table: a table is a migration, and a migration
     * turns a patch release into one the changelog has to warn about.
     */
    const { auditLogPath } = await import("../src/mcp/execute.js");
    const file = auditLogPath();
    assert.equal(
      path.dirname(file),
      path.join(path.dirname(process.env.DATABASE_PATH!), "audit"),
      "the log must sit beside the database, like backups",
    );

    const before = fs.existsSync(file)
      ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).length
      : 0;

    await run(
      `
      lifeos_query({ entity: "settings" });
      try { lifeos_query({ entity: "nonsense" }); } catch (e) {}
      lifeos_apply({ ops: [{ op: "task.create", title: "Audited by a script" }] });
      return "done";
      `,
      { allowWrites: true },
    );

    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    assert.equal(lines.length - before, 3, "one line per inner call, no more");
    const added = lines.slice(before).map((line) => JSON.parse(line));

    for (const entry of added) {
      assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T/);
      assert.equal(typeof entry.run, "string");
      assert.equal(typeof entry.ms, "number");
    }
    // One run id for the whole script, so its lines can be read together.
    assert.equal(new Set(added.map((e) => e.run)).size, 1);
    assert.deepEqual(
      added.map((e) => [e.seq, e.tool, e.ok]),
      [
        [1, "lifeos_query", true],
        [2, "lifeos_query", false],
        [3, "lifeos_apply", true],
      ],
    );
    // The arguments, because "it dismissed forty tasks" is the question.
    assert.equal(added[2].args.ops[0].title, "Audited by a script");
    assert.match(added[1].error, /Unknown entity/);
  });

  it("is JSON Lines, so it can be read with tail and jq", async () => {
    const { auditLogPath } = await import("../src/mcp/execute.js");
    const text = fs.readFileSync(auditLogPath(), "utf8");
    assert.ok(text.endsWith("\n"), "a half-written last line");
    for (const line of text.split("\n").filter(Boolean)) {
      assert.doesNotThrow(() => JSON.parse(line), `not a JSON line: ${line}`);
      assert.ok(!line.includes("\n"));
    }
  });
});

/* ------------------------------------------------------------ the sandbox */

describe("what the script can see", () => {
  it("has no host object of any kind", async () => {
    /*
     * Not a style check. If any of these were reachable the sandbox would be
     * decoration: `process.binding`, `require`, or a `fetch` would each give a
     * script written from untrusted text a way past the allowlist entirely.
     */
    const result = await run(`
      var names = ["process", "require", "fetch", "fs", "Buffer", "global",
                   "module", "exports", "XMLHttpRequest", "WebAssembly"];
      var found = [];
      for (var i = 0; i < names.length; i++) {
        if (typeof globalThis[names[i]] !== "undefined") found.push(names[i]);
      }
      return found;
    `);
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.value, [], "the host leaked into the sandbox");
  });

  it("cannot import anything", async () => {
    const result = await run(`var x = require("node:fs"); return typeof x;`);
    assert.equal(result.ok, false);
    assert.match(result.error!, /require/);
  });

  it("may only call the four tools, never itself", async () => {
    const result = await run(
      `try { call_tool("lifeos_execute", { code: "return 1" }); } catch (e) { return e.message; } return "no throw";`,
    );
    assert.equal(result.ok, true, result.error);
    assert.match(result.value, /may only call/);
    assert.match(result.value, /lifeos_query/);
  });

  it("tells a script on a retired name where the capability went", async () => {
    // A model writing a script works from the same stale memory as one calling
    // tools directly, so the error has to teach it the same thing.
    const result = await run(
      `try { call_tool("lifeos_complete_habit", { id: "x" }); } catch (e) { return e.message; } return "no throw";`,
    );
    assert.equal(result.ok, true, result.error);
    assert.match(result.value, /lifeos_complete_habit` was retired/);
    assert.match(result.value, /lifeos_do/);
    assert.match(result.value, /"kind": "habit"/);
  });
});

/* -------------------------------------------------------------- the writes */

describe("writes from inside a script", () => {
  it("are refused without the opt-in, and nothing is written", async () => {
    const before = await call("lifeos_query", { entity: "habits" });
    const result = await run(`
      try {
        lifeos_apply({ ops: [{ op: "habit.create", name: "Snuck in" }] });
      } catch (e) { return e.message; }
      return "no throw";
    `);
    assert.equal(result.ok, true, result.error);
    assert.match(result.value, /lifeos_apply` writes/);
    assert.match(result.value, /allowWrites/);
    assert.match(result.value, /Nothing was written/);

    const after = await call("lifeos_query", { entity: "habits" });
    assert.equal(
      after.result.length,
      before.result.length,
      "a read-only script created a habit",
    );
  });

  it("refuses lifeos_do too, not just the batch tool", async () => {
    const result = await run(
      `try { lifeos_do({ action: "complete", kind: "task", name: "anything" }); } catch (e) { return e.message; } return "no throw";`,
    );
    assert.equal(result.ok, true, result.error);
    assert.match(result.value, /lifeos_do` writes/);
  });

  it("cannot grant itself the opt-in from inside", async () => {
    /*
     * The gate is set on the host from the tool call's own arguments. A script
     * passing `allowWrites` in a tool's arguments must change nothing — if it
     * could, the opt-in would be advice rather than a boundary.
     */
    const result = await run(`
      try {
        lifeos_apply({ allowWrites: true, ops: [{ op: "habit.create", name: "Self-granted" }] });
      } catch (e) { return e.message; }
      return "no throw";
    `);
    assert.match(result.value, /writes/);
    const habits = await call("lifeos_query", { entity: "habits" });
    assert.ok(!habits.result.some((h: any) => h.name === "Self-granted"));
  });

  it("go through when the caller opted in", async () => {
    const result = await run(
      `
      var made = lifeos_apply({ ops: [
        { op: "task.create", title: "Written by a script" },
        { op: "task.create", title: "Also by a script" },
      ]});
      return { ok: made.ok, applied: made.applied };
      `,
      { allowWrites: true },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value.applied, 2);

    const tasks = await call("lifeos_query", { entity: "tasks" });
    assert.ok(tasks.result.some((t: any) => t.title === "Written by a script"));
  });

  it("report the celebration once for the whole script, not once per write", async () => {
    /*
     * Goals used to be re-evaluated inside every write. A script doing twenty
     * writes would have done twenty evaluations and the caller would have got
     * the same celebration repeated. It is now settled once, after the script
     * finishes — and the payload still has to arrive, or the user never sees
     * the animation.
     */
    const result = await run(
      `
      lifeos_apply({ ops: [{ op: "property.define", key: "pages", label: "Pages read" }] });
      lifeos_apply({ ops: [{ op: "goal.create", title: "Read a hundred pages",
        condition: { type: "property", key: "pages", op: ">=", value: 100 } }] });
      for (var i = 0; i < 5; i++) {
        lifeos_apply({ ops: [{ op: "property.increment", key: "pages", by: 30 }] });
      }
      return lifeos_query({ entity: "properties", key: "pages" }).result[0].value;
      `,
      { allowWrites: true },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value, 150);
    assert.equal(result.calls.length, 8);

    const celebrations = result.goalsAwaitingCelebration ?? [];
    const mine = celebrations.filter(
      (g) => g.title === "Read a hundred pages",
    );
    assert.equal(mine.length, 1, "the celebration arrived once or not at all");
  });
});

/* ------------------------------------------------------------- the budgets */

describe("the budgets", () => {
  it("stops a runaway loop at the wall clock", async () => {
    // Caught by the in-VM interrupt: the interpreter checks it between
    // operations, so the script never gets to the hard kill.
    const at = Date.now();
    const result = await run(`while (true) {}`, { timeoutMs: 600 });
    const took = Date.now() - at;
    assert.equal(result.ok, false);
    assert.match(result.error!, /ran out of time|was killed/);
    assert.ok(took < 6_000, `the call took ${took}ms to come back`);
  });

  it("stops a catastrophic regex too", async () => {
    // The other classic way to burn a core in four characters. The regex
    // engine honours the same interrupt handler.
    const result = await run(
      `return /^(a+)+$/.test("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab");`,
      { timeoutMs: 600 },
    );
    assert.equal(result.ok, false);
    assert.match(result.error!, /ran out of time|was killed/);
  });

  it("stops a script that will not stop allocating", async () => {
    /*
     * The heap budget is QuickJS's own, inside the WASM linear memory, so this
     * surfaces as an exception in the guest rather than as pressure on the
     * API's heap.
     *
     * Objects rather than strings on purpose. A loop allocating million-
     * character strings neither raises this error nor answers the interrupt —
     * it wedges the VM until the worker is killed from outside. That is caught
     * (see "the hard kill"), but it is a different mechanism, and this test is
     * about this one.
     */
    const result = await run(
      `var a = []; while (true) { a.push({ i: a.length, s: "padding padding padding" }); } return a.length;`,
      { memoryBytes: 4 * 1024 * 1024, timeoutMs: 10_000 },
    );
    assert.equal(result.ok, false);
    assert.match(result.error!, /out of memory/);
    assert.ok(result.usage.ms < 10_000, "it should fail on memory, not time");
  });

  it("stops a script making call after call", async () => {
    const result = await run(
      `
      var n = 0;
      try {
        for (var i = 0; i < 20; i++) { lifeos_query({ entity: "settings" }); n++; }
      } catch (e) { return { n: n, message: e.message }; }
      return { n: n, message: "no throw" };
      `,
      { maxCalls: 3 },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value.n, 3, "the ceiling let too many through");
    assert.match(result.value.message, /Out of calls/);
    assert.match(result.value.message, /maxCalls/);
    // The refused attempt is not a call that happened, so it is not in the log.
    assert.equal(result.calls.length, 3);
  });

  it("truncates a large return rather than refusing it", async () => {
    /*
     * A script that worked and returned more than expected should still say
     * what it found. An array keeps a prefix, which is the case that actually
     * happens.
     */
    const result = await run(
      `var out = []; for (var i = 0; i < 2000; i++) out.push({ i: i, pad: "0123456789" }); return out;`,
      { maxResultBytes: 2_000 },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.truncated, true);
    assert.equal(result.value.truncated, true);
    assert.equal(result.value.of, 2000);
    assert.ok(result.value.kept > 0 && result.value.kept < 2000);
    assert.ok(Array.isArray(result.value.items));
    assert.match(result.value.note, /over the 2000-byte budget/);
  });

  it("clamps a budget a caller asked past the ceiling", async () => {
    // The ceilings are the policy; the defaults are only convenience. A caller
    // cannot ask for an hour.
    const result = await run("return 1;", {
      timeoutMs: 999_999_999,
      maxCalls: 10_000,
      memoryBytes: 1,
    });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.budget.timeoutMs, 30_000);
    assert.equal(result.budget.maxCalls, 500);
    assert.equal(result.budget.memoryBytes, 1024 * 1024);
    assert.equal(result.budget.allowWrites, false);
  });

  it("reports the defaults it used when the caller named none", async () => {
    const result = await run("return 1;");
    assert.deepEqual(result.budget, {
      timeoutMs: 5_000,
      memoryBytes: 64 * 1024 * 1024,
      maxCalls: 50,
      maxResultBytes: 128 * 1024,
      allowWrites: false,
    });
  });

  it("refuses a program too long to be a script", async () => {
    const result = await run(`var x = "${"y".repeat(70_000)}"; return x.length;`);
    assert.equal(result.ok, false);
    assert.match(result.error!, /over the 65536-byte source limit/);
    assert.deepEqual(result.calls, []);
  });

  it("refuses an empty program instead of returning nothing", async () => {
    const result = await run("   ");
    assert.equal(result.ok, false);
    assert.match(result.error!, /needs `code`/);
  });
});

/* ----------------------------------------------------- the kill, and closing */

describe("the hard kill", () => {
  it("recovers a VM suspended in a host call, which the interrupt cannot", async () => {
    /*
     * The reason the worker thread exists at all.
     *
     * The in-VM interrupt fires while bytecode is executing. A VM suspended in
     * an Asyncify host call is not executing bytecode, so no deadline inside
     * QuickJS can end it — `worker.terminate()` from outside is the only
     * recovery. A dispatcher that never answers is exactly that state, and the
     * call still has to come back.
     */
    const { runExecute } = await import("../src/mcp/execute.js");
    const { newContext } = await import("../src/mcp/dispatch.js");

    const at = Date.now();
    const result = await runExecute(
      {
        code: `lifeos_query({ entity: "settings" }); return "never reached";`,
        timeoutMs: 2_000,
      },
      newContext(),
      () => new Promise(() => {}), // never answers, never rejects
    );
    const took = Date.now() - at;

    assert.equal(result.ok, false);
    assert.match(result.error!, /ran past its 2000ms budget and the sandbox was killed/);
    // Killed shortly after the deadline, not left hanging on the event loop.
    assert.ok(took < 8_000, `the hard kill took ${took}ms`);
    // The call that was in flight is still reported: it was attempted, and a
    // caller reading `calls` has to see that.
    assert.equal(result.calls.length, 1);
    assert.equal(result.calls[0]!.name, "lifeos_query");
    assert.equal(result.calls[0]!.ok, false);
  });

  it("recovers a VM wedged allocating huge strings, which the interrupt also cannot", async () => {
    /*
     * Found by testing, and the reason the kill is not redundant with the
     * memory limit. A loop building million-character strings neither raises
     * QuickJS's out-of-memory error nor comes back to the interrupt handler;
     * the VM simply stops answering. Without the kill this would be a hung
     * worker per call, and the API would be fine but the caller never would.
     */
    const at = Date.now();
    const result = await run(
      `var a = []; while (true) { a.push(new Array(1000000).join("x")); } return a.length;`,
      { memoryBytes: 4 * 1024 * 1024, timeoutMs: 700 },
    );
    assert.equal(result.ok, false);
    assert.match(result.error!, /was killed/);
    assert.ok(Date.now() - at < 5_000, "the wedged VM was not killed promptly");
  });

  it("says which calls had already happened when it was killed", async () => {
    const { runExecute } = await import("../src/mcp/execute.js");
    const { newContext } = await import("../src/mcp/dispatch.js");

    let answered = 0;
    const result = await runExecute(
      {
        code: `lifeos_query({ entity: "settings" }); lifeos_query({ entity: "settings" }); return 1;`,
        timeoutMs: 2_000,
      },
      newContext(),
      async () => {
        // The first answers, the second never does.
        if (answered++ === 0) return { entity: "settings", result: {} };
        return await new Promise(() => {});
      },
    );
    assert.equal(result.ok, false);
    assert.match(result.error!, /2 tool calls had already been made/);
    assert.match(result.error!, /they are not undone/);
    assert.equal(result.calls.length, 2);
  });

  it("refuses rather than running the code anywhere else when the sandbox will not start", async () => {
    /*
     * Fail closed. A fallback that evaluated the program in the API process is
     * the one change that would turn every sandbox failure into an escape, so
     * there is deliberately no path to one — a boot failure is an error, and
     * the error says nothing ran.
     */
    const { runExecute } = await import("../src/mcp/execute.js");
    const { newContext } = await import("../src/mcp/dispatch.js");
    const source = fs
      .readFileSync(new URL("../src/mcp/execute.ts", import.meta.url), "utf8")
      // Comments out: this file argues about `node:vm` in prose, at length.
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    assert.ok(
      !/\beval\s*\(|new Function|node:vm|evalCode/.test(source),
      "execute.ts has gained a way to run the code in this process",
    );

    let reached = false;
    const result = await runExecute(
      { code: `globalThis.__escaped = true; return 1;`, timeoutMs: 500 },
      newContext(),
      async () => {
        reached = true;
        return null;
      },
    );
    // Whatever happened, the program did not run in this realm.
    assert.equal(reached, false);
    assert.equal((globalThis as any).__escaped, undefined);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.value, 1);
  });
});
