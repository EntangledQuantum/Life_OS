/**
 * The Life OS MCP server: five tools, and the protocol around them.
 *
 * **Transport lives elsewhere on purpose.** This module builds a configured
 * `Server` and hands it back; who it talks to is someone else's problem.
 * `packages/mcp` connects it to stdio for an agent on this machine, and
 * `http.ts` next door serves the same thing over HTTP for one that is not.
 *
 * That split is the whole point. stdio requires a shared filesystem, so an
 * agent in a container or on another host could not reach these tools at all
 * and had to fall back to REST — which is the *apps'* surface, shaped for a
 * screen, and makes an agent reassemble a day out of a dozen round-trips.
 *
 * It lives under `apps/api` rather than in `packages/mcp` because every tool
 * here calls an API service. With the definition over there, the API importing
 * it to serve `/mcp` would have been a cycle.
 *
 * ## What is where
 *
 * This file is the protocol and nothing else — list, call, the result
 * envelope, the goal re-check. The parts it wires together each have their own
 * module and their own reasons:
 *
 * - `tools.ts` — the five definitions, and the vocabularies behind them.
 * - `shapes.ts` — one description of every return shape, compiled into both
 *   `outputSchema` and the TypeScript stub.
 * - `dispatch.ts` — the tools, over the services that already existed.
 * - `execute.ts` / `sandbox-worker.ts` — the code-execution path.
 * - `retired.ts` — where the fifty-six tool names went.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { getDb } from "@life-os/db";
import { evaluateGoals, pendingCelebrations } from "../services/goals.js";
import { TOOLS } from "./published.js";
import { handleTool, newContext, type CallContext } from "./dispatch.js";
import { MCP_SERVER_VERSION } from "./version.js";

export { MCP_SERVER_VERSION };

/**
 * Spec 2026-07-28 wants a `resultType` on every result, and the two values are
 * `complete` and `input_required`.
 *
 * Every tool here answers in one shot — there is nothing a caller could be
 * asked to supply mid-call — so it is always `complete`. It is sent even
 * though the SDK's newest protocol version is 2025-11-25, because the field is
 * additive: a client on an older revision ignores it, and one on the newer
 * revision is told to read an absent `resultType` as `complete` anyway. An
 * error result is still `complete` — the request finished, with a failure as
 * its answer.
 */
const RESULT_TYPE = "complete" as const;

/**
 * Caching hints for `tools/list`, also from 2026-07-28.
 *
 * `public` because this list is static: it is generated at module load from
 * immutable tables and is byte-identical for every caller, carrying no
 * user-specific data at all. `ttlMs` is five minutes rather than something
 * enormous, because the only thing that changes it is a deploy, and five
 * minutes is a short enough window to not have to think about that.
 *
 * The same property is why the table's order must not move: clients key prompt
 * caches on these exact bytes.
 */
const TOOLS_TTL_MS = 300_000;
const TOOLS_CACHE_SCOPE = "public" as const;

/** A goal whose condition is true and whose celebration nobody has watched. */
interface Celebration {
  id: string;
  title: string;
  conditionMetAt: string | null;
  note: string;
}

/**
 * Re-check the goals, once, at the end of the request.
 *
 * Every write re-checks every goal, so a goal fires the moment the thing that
 * completes it is recorded — same contract as the HTTP API. What changed is
 * *when*: it used to run per tool call, which meant a script doing twenty
 * writes evaluated every goal twenty times, and meant three tools that were
 * classified as pure reads skipped the check even though the services behind
 * them wrote. `ctx.dirty` is set by the dispatcher whenever anything actually
 * changed, however deep inside a script, and this runs once afterwards.
 *
 * The celebration list still reaches the caller: it is merged into the result
 * rather than wrapped around it, so `structuredContent` keeps matching the
 * tool's `outputSchema`.
 */
function settleGoals(ctx: CallContext): Celebration[] {
  if (!ctx.dirty) return [];
  try {
    const db = getDb();
    evaluateGoals(db);
    return pendingCelebrations(db).map((goal) => ({
      id: goal.id,
      title: goal.title,
      conditionMetAt: goal.conditionMetAt,
      note: "Met — waiting for the user to see the animation on the dashboard.",
    }));
  } catch (error) {
    // A goal evaluation that throws must not lose the result of the write that
    // triggered it. The write happened; this is bookkeeping on top of it.
    console.error("[goals] evaluation failed:", error);
    return [];
  }
}

/** Is this something `structuredContent` can carry? It wants a JSON object. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== null
  );
}

/**
 * A fresh server per caller.
 *
 * Stateless HTTP builds one of these per request, so this must not close over
 * anything that outlives a call. The tool table is module-level and shared;
 * everything else is derived from the database at dispatch time.
 */
export function createMcpServer(): Server {
  const server = new Server(
    { name: "life-os", version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
    resultType: RESULT_TYPE,
    ttlMs: TOOLS_TTL_MS,
    cacheScope: TOOLS_CACHE_SCOPE,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const ctx = newContext();

    try {
      const result = await handleTool(
        name,
        (args ?? {}) as Record<string, unknown>,
        ctx,
      );

      const celebrations = settleGoals(ctx);
      const payload =
        celebrations.length && isPlainObject(result)
          ? { ...result, goalsAwaitingCelebration: celebrations }
          : celebrations.length
            ? { result, goalsAwaitingCelebration: celebrations }
            : result;

      /*
       * Both payloads, deliberately.
       *
       * `structuredContent` is what the tool's `outputSchema` describes and
       * what a sandboxed script or a typed client reads. The text block is the
       * same data serialised, and it stays because support for
       * `structuredContent` is not reliable enough to depend on — a client
       * that ignores it would otherwise get an empty result. The spec agrees:
       * a tool returning structured output should also return the JSON as
       * text.
       */
      return {
        resultType: RESULT_TYPE,
        content: [
          { type: "text" as const, text: JSON.stringify(payload, null, 2) },
        ],
        ...(isPlainObject(payload) ? { structuredContent: payload } : {}),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      /*
       * Reported as a result rather than a protocol error, so the model sees
       * it and can correct itself. This is also where a caller on one of the
       * fifty-six retired names lands, and the message it gets names its
       * replacement — `structuredContent` is omitted because an error result
       * has nothing matching the tool's output schema to put in it.
       */
      return {
        resultType: RESULT_TYPE,
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  return server;
}
