/**
 * The host side of `lifeos_execute`.
 *
 * ## Why a sandbox at all, on a single-user app
 *
 * Being single-user removes the cross-tenant problem, not the threat model.
 * The author of the code that runs here is a model that reads untrusted text
 * all day — imported notes, web clips, webhook payloads — so what it writes
 * can be steered by what it read. The blast radius is whatever the tools can
 * reach, which is the user's whole life OS. That is why the allowlist, the
 * budgets and the audit log matter more than which interpreter we picked.
 *
 * ## Why QuickJS in WebAssembly
 *
 * - `node:vm` is not a security boundary. The Node documentation says so
 *   outright, and `vm.runInNewContext` is one prototype walk from the host
 *   realm.
 * - `isolated-vm` is in maintenance mode, needs a native toolchain, and on
 *   Node 26 needs v7.x plus `--no-node-snapshot`. Too much liability.
 * - QuickJS compiled to WASM has no host APIs unless we add them, and an
 *   interpreter bug stays inside the WASM linear memory rather than inside
 *   this process. We add exactly one function.
 *
 * ## Why a worker thread as well
 *
 * The in-VM deadline interrupt is not enough on its own. It fires while
 * bytecode is executing; it cannot help while the VM is *suspended* in an
 * Asyncify host call, which is where it spends most of its time. Only
 * `worker.terminate()` from outside recovers that, and if the sandbox ran on
 * the API's own thread there would be no outside. A runaway script would take
 * the server down with it.
 *
 * ## Fail closed
 *
 * If the worker or the WASM runtime will not start, the call is refused. There
 * is no fallback that evaluates the code in this process — a fallback is the
 * one thing that would turn every sandbox failure into an escape.
 */
import { Worker } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolveDbPath } from "@life-os/db";
import type { CallContext, ToolCallRecord } from "./dispatch.js";
import { SANDBOX_TOOLS } from "./tools.js";

export type Dispatcher = (
  name: string,
  args: Record<string, unknown>,
  ctx: CallContext,
) => Promise<unknown>;

/**
 * Budget defaults, chosen for the work this is actually for: read a list,
 * filter it, write the handful that matched.
 *
 * Five seconds is generous for that and short enough that a stuck call is not
 * mistaken for a slow one. Sixty-four mebibytes is about twice what the
 * largest realistic read needs after `lifeos_query` strips the data URIs.
 * Fifty calls is a loop over a day's work, not over a year's. A hundred and
 * twenty-eight kibibytes of result is more than any answer a model can use.
 *
 * All four are per-call overridable up to the ceilings below, and the ceilings
 * are the real policy — a caller cannot ask for an hour.
 */
export const EXECUTE_DEFAULTS = {
  timeoutMs: 5_000,
  memoryBytes: 64 * 1024 * 1024,
  maxCalls: 50,
  maxResultBytes: 128 * 1024,
} as const;

export const EXECUTE_CEILINGS = {
  timeoutMs: 30_000,
  memoryBytes: 256 * 1024 * 1024,
  maxCalls: 500,
  maxResultBytes: 1024 * 1024,
} as const;

/** A program longer than this is not a script, it is a mistake. */
const MAX_SOURCE_BYTES = 64 * 1024;

/**
 * How long to wait past the deadline before killing the worker.
 *
 * The in-VM interrupt should already have ended the run and the worker should
 * be posting its answer, so this is the margin for that to happen — not a
 * second budget. Too short and a script that finished at the buzzer is killed
 * before its result gets out.
 */
const KILL_GRACE_MS = 750;

/** The guest never sees a WASM module boot, so this is the host's own patience. */
const BOOT_TIMEOUT_MS = 10_000;

/** Enough console lines to debug with, not enough to be a side channel. */
const MAX_LOG_LINES = 50;
const MAX_LOG_CHARS = 300;

export interface ExecuteBudget {
  timeoutMs: number;
  memoryBytes: number;
  maxCalls: number;
  maxResultBytes: number;
  allowWrites: boolean;
}

function clampBudget(args: Record<string, unknown>): ExecuteBudget {
  const pick = (
    raw: unknown,
    fallback: number,
    ceiling: number,
    floor: number,
  ) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(ceiling, Math.max(floor, Math.floor(n)));
  };
  return {
    timeoutMs: pick(args.timeoutMs, EXECUTE_DEFAULTS.timeoutMs, EXECUTE_CEILINGS.timeoutMs, 50),
    memoryBytes: pick(
      args.memoryBytes,
      EXECUTE_DEFAULTS.memoryBytes,
      EXECUTE_CEILINGS.memoryBytes,
      1024 * 1024,
    ),
    maxCalls: pick(args.maxCalls, EXECUTE_DEFAULTS.maxCalls, EXECUTE_CEILINGS.maxCalls, 0),
    maxResultBytes: pick(
      args.maxResultBytes,
      EXECUTE_DEFAULTS.maxResultBytes,
      EXECUTE_CEILINGS.maxResultBytes,
      256,
    ),
    allowWrites: args.allowWrites === true,
  };
}

/**
 * The ceiling on one *inner* result, which is not the same budget as the
 * final value.
 *
 * A script legitimately reads two hundred tasks and returns three titles, so
 * the inner read has to be allowed to be larger than what comes out. But it
 * cannot be unbounded either: `{entity:"export"}` is the whole database, and
 * pushing that through `JSON.parse` inside a 64 MiB heap is an out-of-memory
 * the caller cannot interpret. Refusing it with its size is an answer.
 */
function callResultCeiling(budget: ExecuteBudget): number {
  return Math.max(1024 * 1024, budget.maxResultBytes * 4);
}

/* ------------------------------------------------------------- the audit */

/**
 * One line per inner call: to the operator's log, and to a file that outlives
 * the conversation.
 *
 * `calls` in the reply is for the model, so it can say what actually happened
 * rather than what it asked for. These two are for everyone else. A script
 * turns twenty operations into one visible step, and that lost visibility is
 * the thing this path trades away — a `lifeos_execute` that quietly dismissed
 * forty tasks has to leave something behind once the conversation is gone, and
 * a process log that was never captured is not something.
 *
 * A file rather than a table, deliberately: a table means a migration, and a
 * migration turns a patch release into one the changelog has to warn about.
 * This is append-only JSON Lines next to the database, beside `backups/`,
 * readable with `tail` or `jq` and trivially greppable for a tool name.
 *
 * stderr, not stdout, for the console half — stdout is the stdio transport's
 * JSON-RPC stream and a log line in it corrupts the frame.
 */
function audit(record: ToolCallRecord, run: string): void {
  const args = JSON.stringify(record.args);
  console.error(
    `[mcp:execute] ${run} #${record.seq} ${record.name} ` +
      `${record.ok ? "ok" : "FAILED"} ${record.ms}ms ${record.bytes}b ` +
      `args=${args.length > 400 ? `${args.slice(0, 400)}…` : args}` +
      `${record.error ? ` error=${record.error}` : ""}`,
  );
  appendAuditLine(record, run);
}

/** `data/audit/mcp-execute.jsonl`, beside the database and its backups. */
export function auditLogPath(): string {
  return path.join(path.dirname(resolveDbPath()), "audit", "mcp-execute.jsonl");
}

/**
 * How large the log may get before it is rolled over, and how much history
 * that leaves: one previous file, so at most twice this on disk.
 *
 * Four mebibytes is tens of thousands of calls — far more than a single user
 * can generate in months of scripting, and small enough that it cannot quietly
 * become the largest thing in the data directory.
 */
const AUDIT_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Stop trying after the first failure.
 *
 * A read-only data directory or a full disk must not turn every inner call
 * into another failed write and another warning; and it must never fail the
 * call itself, because the write it is recording has already happened.
 */
let auditBroken = false;

function appendAuditLine(record: ToolCallRecord, run: string): void {
  if (auditBroken) return;
  try {
    const file = auditLogPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });

    // Rolled before the write rather than after, so the cap is a cap rather
    // than a cap plus one line.
    try {
      if (fs.statSync(file).size >= AUDIT_MAX_BYTES) {
        fs.renameSync(file, `${file}.1`);
      }
    } catch {
      /* no file yet, or a rename another process won; either is fine */
    }

    fs.appendFileSync(
      file,
      `${JSON.stringify({
        at: new Date().toISOString(),
        run,
        seq: record.seq,
        tool: record.name,
        args: record.args,
        ok: record.ok,
        ms: record.ms,
        bytes: record.bytes,
        ...(record.error ? { error: record.error } : {}),
      })}\n`,
      "utf8",
    );
  } catch (error) {
    auditBroken = true;
    console.error(
      `[mcp:execute] the audit log cannot be written, so inner calls are only ` +
        `in this process's stderr from here on: ${
          error instanceof Error ? error.message : String(error)
        }`,
    );
  }
}

/* ------------------------------------------------------------- truncation */

interface Truncated {
  value: unknown;
  truncated: boolean;
  bytes: number;
}

/**
 * Bring a value under the budget rather than refusing it.
 *
 * A script that worked and returned more than expected should still tell the
 * caller what it found. An array keeps a prefix of its elements, which is the
 * case that actually happens; a long string is cut; anything else becomes the
 * leading bytes of its own JSON, clearly marked, because a half-parsed object
 * is worse than an honest fragment.
 */
export function truncateValue(value: unknown, max: number): Truncated {
  const encoded = JSON.stringify(value ?? null) ?? "null";
  if (encoded.length <= max) {
    return { value, truncated: false, bytes: encoded.length };
  }

  if (Array.isArray(value)) {
    const kept: unknown[] = [];
    let size = 2; // the brackets
    for (const item of value) {
      const piece = (JSON.stringify(item ?? null) ?? "null").length + 1;
      if (size + piece > max - 120) break;
      kept.push(item);
      size += piece;
    }
    return {
      value: {
        truncated: true,
        kept: kept.length,
        of: value.length,
        note: `The returned array was ${encoded.length} bytes, over the ${max}-byte budget. These are the first ${kept.length} of ${value.length}.`,
        items: kept,
      },
      truncated: true,
      bytes: encoded.length,
    };
  }

  if (typeof value === "string") {
    return {
      value: {
        truncated: true,
        note: `The returned string was ${value.length} characters, over the ${max}-byte budget.`,
        text: value.slice(0, Math.max(0, max - 200)),
      },
      truncated: true,
      bytes: encoded.length,
    };
  }

  return {
    value: {
      truncated: true,
      note: `The returned value was ${encoded.length} bytes, over the ${max}-byte budget. This is its leading JSON, as text — return less from the script instead.`,
      json: encoded.slice(0, Math.max(0, max - 200)),
    },
    truncated: true,
    bytes: encoded.length,
  };
}

/* ------------------------------------------------------------ worker path */

/**
 * Where the worker lives.
 *
 * `.ts` first because this project runs from source — `package.json` points
 * `main` at a `.ts` file and there is no build step — and `.js` after it so a
 * future build does not have to come back here. The worker itself imports
 * nothing from this project, which is both what lets plain `node` load it
 * without a loader and a boundary worth keeping: it cannot reach the database
 * even by accident.
 */
function workerPath(): string {
  for (const ext of ["ts", "js"] as const) {
    const candidate = fileURLToPath(
      new URL(`./sandbox-worker.${ext}`, import.meta.url),
    );
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error("sandbox-worker is missing next to execute.ts");
}

/* ----------------------------------------------------------------- the run */

export interface ExecuteResult {
  ok: boolean;
  value?: unknown;
  truncated: boolean;
  calls: ToolCallRecord[];
  logs?: string[];
  usage: { ms: number; calls: number; resultBytes: number };
  budget: ExecuteBudget;
  error?: string;
}

type WorkerMessage =
  | { kind: "ready" }
  | { kind: "call"; id: number; name: string; args: string }
  | { kind: "done"; json: string; logs: string[] }
  | { kind: "fail"; error: string; logs: string[] };

export async function runExecute(
  args: Record<string, unknown>,
  ctx: CallContext,
  dispatch: Dispatcher,
): Promise<ExecuteResult> {
  const code = typeof args.code === "string" ? args.code : "";
  const budget = clampBudget(args);
  const calls: ToolCallRecord[] = [];
  const started = Date.now();
  /* Short, and only has to be unique among recent runs: it is what groups one
   * script's lines together in the audit log. */
  const run = randomUUID().slice(0, 8);

  const refuse = (error: string): ExecuteResult => ({
    ok: false,
    truncated: false,
    calls,
    usage: { ms: Date.now() - started, calls: calls.length, resultBytes: 0 },
    budget,
    error,
  });

  if (!code.trim()) {
    return refuse("lifeos_execute needs `code`: the program to run.");
  }
  if (Buffer.byteLength(code, "utf8") > MAX_SOURCE_BYTES) {
    return refuse(
      `The program is ${Buffer.byteLength(code, "utf8")} bytes, over the ${MAX_SOURCE_BYTES}-byte source limit. ` +
        `If it is that long it is doing work that belongs in the app, not in a script.`,
    );
  }

  /*
   * The write gate is set here, on the host, and read by the dispatcher the
   * worker talks to. Nothing the script sends can reach it.
   */
  ctx.allowWrites = budget.allowWrites;

  let worker: Worker;
  try {
    worker = new Worker(workerPath(), {
      workerData: {
        code,
        memoryBytes: budget.memoryBytes,
        timeoutMs: budget.timeoutMs,
        tools: SANDBOX_TOOLS,
        maxLogLines: MAX_LOG_LINES,
        maxLogChars: MAX_LOG_CHARS,
      },
      /*
       * The guest's heap is WASM linear memory and is bounded by QuickJS's own
       * limit, not by V8's. This bounds the *worker's* JavaScript — the JSON
       * strings crossing the boundary — so a pathological reply cannot grow
       * without limit on this side either.
       */
      resourceLimits: {
        maxOldGenerationSizeMb: Math.ceil(budget.memoryBytes / (1024 * 1024)) + 64,
        stackSizeMb: 4,
      },
      // Nothing to say on stdout, and letting it through would interleave with
      // the stdio transport's JSON-RPC stream.
      stdout: true,
      stderr: true,
    });
  } catch (error) {
    // Fail closed. There is deliberately no in-process fallback.
    return refuse(
      `The sandbox would not start, so nothing was run: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  const ceiling = callResultCeiling(budget);
  const deadline = started + budget.timeoutMs;

  return await new Promise<ExecuteResult>((resolve) => {
    let settled = false;
    let booted = false;
    let seq = 0;

    const finish = (result: ExecuteResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      clearTimeout(bootTimer);
      void worker.terminate();
      resolve(result);
    };

    const done = (
      ok: boolean,
      value: unknown,
      logs: string[] | undefined,
      error?: string,
    ) => {
      const cut = ok
        ? truncateValue(value, budget.maxResultBytes)
        : { value: undefined, truncated: false, bytes: 0 };
      finish({
        ok,
        ...(ok ? { value: cut.value } : {}),
        truncated: cut.truncated,
        calls,
        ...(logs?.length ? { logs } : {}),
        usage: {
          ms: Date.now() - started,
          calls: calls.length,
          resultBytes: cut.bytes,
        },
        budget,
        ...(error ? { error } : {}),
      });
    };

    /*
     * The hard kill. The in-VM interrupt handles a runaway loop; this handles
     * everything it cannot see — a VM suspended mid-Asyncify, a worker wedged
     * before QuickJS even loaded, a WASM trap that never unwinds.
     */
    const killTimer = setTimeout(() => {
      done(
        false,
        undefined,
        undefined,
        `The script ran past its ${budget.timeoutMs}ms budget and the sandbox was killed. ` +
          `${calls.length} tool call${calls.length === 1 ? "" : "s"} had already been made and ` +
          `those are in \`calls\` — they are not undone. Raise timeoutMs (up to ${EXECUTE_CEILINGS.timeoutMs}) ` +
          `or do less in one script.`,
      );
    }, budget.timeoutMs + KILL_GRACE_MS);

    const bootTimer = setTimeout(() => {
      if (!booted) {
        done(
          false,
          undefined,
          undefined,
          "The sandbox runtime did not start within " +
            `${BOOT_TIMEOUT_MS}ms, so nothing was run.`,
        );
      }
    }, BOOT_TIMEOUT_MS);

    const reply = (id: number, payload: Record<string, unknown>) => {
      if (settled) return;
      try {
        worker.postMessage({ id, json: JSON.stringify(payload) });
      } catch {
        /* The worker is gone; the kill timer or `exit` will settle this. */
      }
    };

    worker.on("message", (message: WorkerMessage) => {
      if (message.kind === "ready") {
        booted = true;
        clearTimeout(bootTimer);
        return;
      }

      if (message.kind === "done") {
        let value: unknown;
        try {
          value = message.json === undefined ? undefined : JSON.parse(message.json);
        } catch {
          done(
            false,
            undefined,
            message.logs,
            "The script returned something that is not JSON. Return plain data — objects, arrays, numbers, strings.",
          );
          return;
        }
        done(true, value, message.logs);
        return;
      }

      if (message.kind === "fail") {
        done(false, undefined, message.logs, `The script threw: ${message.error}`);
        return;
      }

      if (message.kind !== "call") return;

      void (async () => {
        const { id, name } = message;
        let parsed: Record<string, unknown> = {};
        try {
          parsed = message.args ? (JSON.parse(message.args) as Record<string, unknown>) : {};
        } catch {
          reply(id, { ok: false, error: "Arguments must be a plain JSON object." });
          return;
        }

        if (Date.now() > deadline) {
          reply(id, {
            ok: false,
            error: `Out of time: the ${budget.timeoutMs}ms budget is spent.`,
          });
          return;
        }

        if (calls.length >= budget.maxCalls) {
          reply(id, {
            ok: false,
            error:
              `Out of calls: this script has already made ${calls.length}, which is its ` +
              `maxCalls budget. Fetch in bulk — one lifeos_query over a list beats one call per item — ` +
              `or raise maxCalls (up to ${EXECUTE_CEILINGS.maxCalls}).`,
          });
          return;
        }

        const at = Date.now();
        const record: ToolCallRecord = {
          seq: ++seq,
          name,
          args: parsed,
          ok: false,
          ms: 0,
          bytes: 0,
        };
        /*
         * Logged before the call is attempted and pushed whatever happens.
         * A script collapses many operations into one visible step, and that
         * lost visibility is the thing this whole path trades away — so the
         * log is not conditional on success.
         */
        calls.push(record);
        ctx.audit.push(record);

        try {
          const value = await dispatch(name, parsed, ctx);
          const json = JSON.stringify(value ?? null) ?? "null";
          record.ms = Date.now() - at;
          record.bytes = json.length;

          if (json.length > ceiling) {
            record.error = `result too large (${json.length} bytes)`;
            reply(id, {
              ok: false,
              error:
                `\`${name}\` answered with ${json.length} bytes, over the ${ceiling}-byte ` +
                `limit on one call inside a script. Narrow it — filters, a limit, a smaller ` +
                `scope — or make the call directly instead of from a script.`,
            });
            return;
          }

          record.ok = true;
          reply(id, { ok: true, value: value ?? null });
        } catch (error) {
          record.ms = Date.now() - at;
          record.error = error instanceof Error ? error.message : String(error);
          reply(id, { ok: false, error: record.error });
        } finally {
          audit(record, run);
        }
      })();
    });

    worker.on("error", (error) => {
      done(
        false,
        undefined,
        undefined,
        `The sandbox failed: ${error.message}. Nothing beyond the calls in \`calls\` happened.`,
      );
    });

    worker.on("exit", () => {
      // Only reached before a result if the worker died on its own.
      done(
        false,
        undefined,
        undefined,
        booted
          ? "The sandbox exited without returning a value."
          : "The sandbox exited before its runtime started, so nothing was run.",
      );
    });
  });
}
