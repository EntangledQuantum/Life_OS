/**
 * The sandbox, on its own thread.
 *
 * **This file imports nothing from this project, and must not start.** Two
 * reasons, and both matter:
 *
 * 1. It is a boundary. The worker holds the only QuickJS instance and the only
 *    code a model wrote; giving it a path to `getDb()` would mean the sandbox
 *    could reach the database without going through the host's allowlist, the
 *    write gate or the audit log. It cannot reach them because it has not got
 *    them — the one thing it can do is ask the parent thread, which decides.
 * 2. It is loadable. The rest of this project writes `./foo.js` to import
 *    `foo.ts`, which needs `tsx`; with only `node:*` and one real package
 *    here, plain `node` type-stripping loads this file too. The API is started
 *    both ways.
 *
 * ## The shape of a call
 *
 * The guest's `call_tool` looks synchronous and is, from inside. Underneath it
 * is an Asyncify host function: QuickJS suspends the whole VM, the worker
 * posts a message to the parent, the parent dispatches the real tool and posts
 * back, and the VM resumes with the answer. That is what the Asyncify build is
 * for — roughly double the WASM size and about 40% of sync speed, which buys a
 * guest that can call out without the script having to be written in promises.
 *
 * The deadlock to avoid is the host awaiting the guest while the guest awaits
 * the host. It cannot happen here: the parent never calls back into this
 * worker's VM, it only answers. Every reply is correlated by id, so an answer
 * arriving after its caller gave up is dropped rather than resuming the wrong
 * call.
 */
import { parentPort, workerData } from "node:worker_threads";
import { newQuickJSAsyncWASMModule, RELEASE_ASYNC } from "quickjs-emscripten";

interface Data {
  code: string;
  memoryBytes: number;
  timeoutMs: number;
  tools: string[];
  maxLogLines: number;
  maxLogChars: number;
}

const data = workerData as Data;
const port = parentPort;
if (!port) throw new Error("sandbox-worker must be run as a worker thread");

/* ------------------------------------------------- talking to the parent */

const pending = new Map<number, (json: string) => void>();
let seq = 0;

port.on("message", (message: { id: number; json: string }) => {
  const settle = pending.get(message.id);
  if (!settle) return; // Answer to a call nobody is waiting for any more.
  pending.delete(message.id);
  settle(message.json);
});

function askParent(name: string, args: string): Promise<string> {
  const id = ++seq;
  return new Promise<string>((resolve) => {
    pending.set(id, resolve);
    port!.postMessage({ kind: "call", id, name, args });
  });
}

/* ------------------------------------------------------------- the guest */

/**
 * What the guest gets, and all it gets.
 *
 * `__call` is the single injected host function. Everything else here is
 * ordinary JavaScript running inside the sandbox: the typed wrappers so the
 * declarations in `lifeos_execute`'s description are real functions, and a
 * `console` that is a plain in-guest array — no host object, no I/O, just
 * strings handed back with the result so a script can be debugged without
 * guessing.
 */
function prelude(tools: string[], maxLines: number, maxChars: number): string {
  const wrappers = tools
    .map(
      (tool) =>
        `globalThis.${tool} = function (args) { return call_tool(${JSON.stringify(tool)}, args || {}); };`,
    )
    .join("\n");

  return `
globalThis.__logs = [];
globalThis.call_tool = function (name, args) {
  if (typeof name !== "string") throw new TypeError("call_tool(name, args): name must be a string");
  var reply = JSON.parse(__call(name, args == null ? {} : args));
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
};
${wrappers}
var __say = function (level) {
  return function () {
    if (__logs.length >= ${maxLines}) return;
    var parts = [];
    for (var i = 0; i < arguments.length; i++) {
      var a = arguments[i];
      try {
        parts.push(typeof a === "string" ? a : JSON.stringify(a));
      } catch (e) {
        parts.push(String(a));
      }
    }
    __logs.push((level + " " + parts.join(" ")).slice(0, ${maxChars}));
  };
};
globalThis.console = { log: __say("log"), info: __say("log"), warn: __say("warn"), error: __say("error"), debug: __say("log") };
`;
}

async function main(): Promise<void> {
  const QuickJS = await newQuickJSAsyncWASMModule(RELEASE_ASYNC);
  const runtime = QuickJS.newRuntime();

  /*
   * Three guards, and they catch different things.
   *
   * The memory limit is what stops `while (true) a.push(...)`; it surfaces as
   * "out of memory" inside the VM. The stack size stops unbounded recursion
   * before it reaches the WASM stack, which would be a trap rather than an
   * exception. The interrupt is the clock, checked by the interpreter between
   * operations — and by the regex engine, which is the other classic way to
   * burn a core with four characters of source.
   */
  runtime.setMemoryLimit(data.memoryBytes);
  runtime.setMaxStackSize(1024 * 1024);
  const deadline = Date.now() + data.timeoutMs;
  runtime.setInterruptHandler(() => Date.now() > deadline);

  const context = runtime.newContext();
  let logs: string[] = [];

  const readLogs = (): string[] => {
    try {
      const handle = context.getProp(context.global, "__logs");
      const value = context.dump(handle) as unknown;
      handle.dispose();
      return Array.isArray(value) ? (value as string[]) : [];
    } catch {
      return [];
    }
  };

  try {
    const host = context.newAsyncifiedFunction(
      "__call",
      async (nameHandle, argsHandle) => {
        let name = "";
        let args = "{}";
        try {
          name = context.getString(nameHandle);
          args = JSON.stringify(argsHandle ? context.dump(argsHandle) : {});
        } catch (error) {
          // A bad argument is the guest's mistake, and it has to come back as
          // a reply the prelude can turn into a throw — not as a host crash.
          return context.newString(
            JSON.stringify({
              ok: false,
              error: `Could not read the arguments: ${
                error instanceof Error ? error.message : String(error)
              }`,
            }),
          );
        }
        const json = await askParent(name, args);
        return context.newString(json);
      },
    );
    context.setProp(context.global, "__call", host);
    host.dispose();

    context.unwrapResult(
      await context.evalCodeAsync(
        prelude(data.tools, data.maxLogLines, data.maxLogChars),
        "prelude.js",
      ),
    ).dispose();

    port!.postMessage({ kind: "ready" });

    /*
     * Wrapped in a function so the program can `return` a value, which is how
     * the description tells a model to hand one back — and so a bare `const`
     * at the top of the script does not leak into the global object where the
     * next statement could be surprised by it.
     */
    const result = await context.evalCodeAsync(
      `(function () {\n"use strict";\n${data.code}\n})()`,
      "script.js",
    );
    logs = readLogs();

    const handle = context.unwrapResult(result);
    let json: string;
    try {
      const value = context.dump(handle) as unknown;
      json = JSON.stringify(value === undefined ? null : value) ?? "null";
    } finally {
      handle.dispose();
    }
    port!.postMessage({ kind: "done", json, logs });
  } catch (error) {
    if (!logs.length) logs = readLogs();
    port!.postMessage({
      kind: "fail",
      error: explain(error, Date.now() > deadline),
      logs,
    });
  } finally {
    // Disposed in order; a context outliving its runtime is a hard crash
    // rather than a leak, and this is the one place that can get it wrong.
    try {
      context.dispose();
    } catch {
      /* already gone */
    }
    try {
      runtime.dispose();
    } catch {
      /* already gone */
    }
  }
}

/**
 * QuickJS's own words, made into something a reader can act on.
 *
 * "interrupted" and "out of memory" are the two that arrive with no context at
 * all, and they are exactly the two a caller needs to tell apart from a bug in
 * their own script.
 */
function explain(error: unknown, pastDeadline: boolean): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/interrupted/i.test(raw)) {
    return pastDeadline
      ? "it ran out of time. The wall-clock budget was spent, so the interpreter stopped it mid-statement."
      : "it was interrupted.";
  }
  if (/out of memory/i.test(raw)) {
    return "it ran out of memory. The heap budget was spent — hold less at once, or fetch in smaller pieces.";
  }
  if (/stack overflow/i.test(raw)) {
    return "it overflowed the stack, which usually means unbounded recursion.";
  }
  return raw;
}

main().catch((error: unknown) => {
  /*
   * The last resort: the WASM module would not load, or something threw
   * outside the run itself. Reported rather than swallowed, because the parent
   * refuses the call on it — there is no path here that falls back to running
   * the code anywhere else.
   */
  try {
    port!.postMessage({
      kind: "fail",
      error: `the sandbox runtime failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
      logs: [],
    });
  } catch {
    /* The parent has gone; its kill timer will settle the call. */
  }
});
