/**
 * MCP over HTTP, for an agent that is not on this machine.
 *
 * stdio was the only transport, and stdio means a shared filesystem: the client
 * spawns the server as a child process and talks down its pipes. An agent in a
 * container, on a gateway, or on another host cannot do that. Those agents were
 * falling back to the REST API — which is the *apps'* surface. It answers "give
 * me the dashboard", not "tell me what happened on the 3rd", so an agent
 * reassembles a day out of a dozen calls and gets a screen's view of the data
 * rather than the whole of it.
 *
 * Same tools, same database, same token. Only the pipe is different.
 */
import type { Context } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "./server.js";

/**
 * JSON-RPC code for a request whose headers contradict its body.
 *
 * Spec 2026-07-28 reserves -32020..-32099 for MCP and gives this one the name
 * `HeaderMismatch`, paired with HTTP 400.
 */
const HEADER_MISMATCH = -32020;

/**
 * `Mcp-Name` carries a tool name, which may not be plain ASCII. The spec wraps
 * a non-ASCII value in this sentinel, and it has to be decoded before the
 * value can be compared with the body.
 */
function decodeHeaderValue(raw: string): string {
  const match = /^=\?base64\?(.*)\?=$/.exec(raw);
  if (!match) return raw;
  try {
    return Buffer.from(match[1]!, "base64").toString("utf8");
  } catch {
    return raw;
  }
}

/**
 * Check the 2026-07-28 request-metadata headers against the body — when they
 * are there.
 *
 * The headers exist so a gateway can route and authorise a call without
 * parsing the body, which only works if a server that *does* parse the body
 * refuses any disagreement between the two. Otherwise the headers become a
 * place to lie: claim `Mcp-Method: tools/list` to get past a proxy that only
 * allows reads, and send `tools/call` in the body.
 *
 * **Validated when present, never required.** The spec makes them mandatory
 * for clients on that revision, but the SDK we are on negotiates 2025-11-25 at
 * newest and no current client sends them — so demanding them would 400 every
 * real caller to satisfy a revision none of them speaks. Checking what does
 * arrive costs one string compare and closes the lie; requiring it closes the
 * server. A batch body is skipped: the headers describe a single request, and
 * the spec does not define them for anything else.
 *
 * Returns the problem, or null if there is nothing to complain about.
 */
function headerMismatch(
  c: Context,
  body: unknown,
): { message: string } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;

  const envelope = body as {
    method?: unknown;
    params?: { name?: unknown; uri?: unknown };
  };

  const method = c.req.header("Mcp-Method");
  if (method !== undefined && typeof envelope.method === "string") {
    const claimed = decodeHeaderValue(method);
    if (claimed !== envelope.method) {
      return {
        message:
          `Mcp-Method says "${claimed}" and the body says "${envelope.method}". ` +
          `The header is what a gateway routes on, so a request where the two ` +
          `disagree is refused rather than guessed at.`,
      };
    }
  }

  const name = c.req.header("Mcp-Name");
  const bodyName =
    typeof envelope.params?.name === "string"
      ? envelope.params.name
      : typeof envelope.params?.uri === "string"
        ? envelope.params.uri
        : undefined;
  if (name !== undefined && bodyName !== undefined) {
    const claimed = decodeHeaderValue(name);
    if (claimed !== bodyName) {
      return {
        message:
          `Mcp-Name says "${claimed}" and the body names "${bodyName}". ` +
          `Refused for the same reason: the header is the part a gateway can see.`,
      };
    }
  }

  return null;
}

/**
 * One server and one transport per request, and nothing kept between them.
 *
 * Stateless is the right shape here rather than a concession. Sessions exist so
 * a server can push notifications to a client between calls and resume a
 * dropped stream; Life OS pushes nothing — every tool is a request the agent
 * made and a reply it waits for. Holding session state would mean a map of
 * live transports keyed by an id, entries leaking whenever an agent goes away
 * without saying goodbye, and a restart silently invalidating every client.
 *
 * The cost is one object allocation per call. The tool table is module-level
 * and shared; what gets built here is the dispatch wrapper around it.
 */
export async function handleMcpRequest(c: Context): Promise<Response> {
  /*
   * POST only, deliberately.
   *
   * GET on an MCP endpoint opens a server-initiated SSE stream, and the spec
   * explicitly allows answering it with 405 when the server has nothing to
   * push. Accepting it would mean holding an open stream — with its keep-alive
   * timer — for every agent that ever connected, to carry messages that do not
   * exist. Clients handle the 405 and use POST, which is the only thing they
   * need.
   *
   * Spec 2026-07-28 since removed the GET stream and session ids from the
   * transport outright, and says a server on that revision should answer GET
   * with 405. So this was not a concession to be undone later — it is where
   * the spec went, and the code already reads as that revision wants.
   */
  if (c.req.method !== "POST") {
    return c.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message:
            "Life OS serves MCP over POST only. There are no server-initiated messages to stream, so this endpoint does not open an SSE channel.",
        },
        id: null,
      },
      405,
      { Allow: "POST" },
    );
  }

  /*
   * Cloned before anything reads it, because the transport needs the original
   * body intact. Reading the clone is the only way to compare the request
   * metadata headers with what they claim to describe.
   */
  let body: unknown;
  try {
    body = await c.req.raw.clone().json();
  } catch {
    // Not JSON, or no body. The transport will say so better than we can.
    body = undefined;
  }

  const mismatch = headerMismatch(c, body);
  if (mismatch) {
    return c.json(
      {
        jsonrpc: "2.0",
        error: { code: HEADER_MISMATCH, message: mismatch.message },
        id:
          body && typeof body === "object" && "id" in body
            ? ((body as { id: unknown }).id as string | number | null)
            : null,
      },
      400,
    );
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    // Explicitly undefined: this is what puts the transport in stateless mode.
    sessionIdGenerator: undefined,
    /*
     * Answer with a plain JSON body instead of an SSE frame. Every tool here
     * returns in one shot, so a stream would be a single event followed by a
     * close — more moving parts for a client to get wrong, and harder to try
     * with curl when something is not working.
     */
    enableJsonResponse: true,
  });

  const server = createMcpServer();
  await server.connect(transport);

  try {
    return await transport.handleRequest(c.req.raw);
  } finally {
    /*
     * Both are per-request, so they are released here rather than left for the
     * garbage collector — `enableJsonResponse` means the body is complete by
     * the time handleRequest resolves, so there is nothing still writing.
     */
    void transport.close().catch(() => {});
  }
}
