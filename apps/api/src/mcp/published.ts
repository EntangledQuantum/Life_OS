/**
 * The table `tools/list` returns.
 *
 * Its own module because of what it is made of: the specs and vocabularies
 * live in `tools.ts`, the line ranges come from `reference.ts`, and
 * `reference.ts` reads the specs — so the one place that needs both sits
 * downstream of both. Putting the table in `tools.ts` would make that a cycle.
 *
 * Each description is three things and nothing else: the first line, which is
 * what tool discovery greps; the handful of rules without which the *first*
 * call is wrong; and a pointer to the tool's own line range in
 * `docs/skills/life-os/TOOLS.md`. Everything else a caller might want is in
 * that file, addressed so it can be read a section at a time.
 */
import { outputSchema } from "./shapes.js";
import { referencePointer } from "./reference.js";
import { ESSENTIALS, TOOL_SPECS, inputSchema } from "./tools.js";

export interface PublishedTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

/**
 * Built once at module load — immutable and identical for every caller, which
 * is what lets the stateless transport make a fresh `Server` per request
 * without rebuilding any of this.
 *
 * Order is `TOOL_SPECS` order and must stay stable: the list is cacheable and
 * clients key prompt caches on the exact bytes.
 */
export const TOOLS: PublishedTool[] = TOOL_SPECS.map((tool) => ({
  name: tool.name,
  description: [
    tool.summary,
    ESSENTIALS[tool.name] ?? "",
    referencePointer(tool.name),
  ]
    .filter(Boolean)
    .join("\n\n"),
  inputSchema: inputSchema(tool.input),
  outputSchema: outputSchema(tool.output),
}));
