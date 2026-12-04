/**
 * The tool reference, generated: one file per tool under
 * `docs/skills/life-os/references/`.
 *
 * ## Why not in the description
 *
 * A tool description is unconditional. Every client pays for every byte of it
 * on every cold prompt, whether or not it ever makes that call — which is how
 * five tools came to cost more context than the fifty-six they replaced: the
 * complete type declarations for every return shape sat inside
 * `lifeos_execute`'s description, eleven thousand characters of them, mostly
 * read by agents that were never going to run a script.
 *
 * The size was never the problem. Being unconditional was. A skill is a
 * directory: the host loads `SKILL.md` and nothing else until something asks
 * for a file by name, so the file name is the address. An agent that is about
 * to write a script reads `references/lifeos_execute.md`; an agent completing
 * a habit never pays for it. Each file can then be as long as the tool
 * deserves — that is the whole point of having them.
 *
 * ## Why generated, and never edited
 *
 * One generator, every consumer: the `outputSchema`s, the sandbox stub and
 * these files all come out of the same tables in `tools.ts` and `shapes.ts`.
 * The last time a return shape existed in two places the two disagreed, and
 * the one a model trusted was the wrong one. A hand-maintained copy of these
 * files would be that bug again with more surface, and `test/mcp-doc.test.ts`
 * fails if the committed copies and the tables ever part company.
 */
import { specToTypeScript, shapeToTypeScript, SHAPES, type Spec } from "./shapes.js";
import {
  ESSENTIALS,
  TOOL_SPECS,
  buildStubParts,
  collectToolShapes,
  executeDetail,
  objectTypeScript,
  type Effect,
  type InFields,
  type ToolSpec,
} from "./tools.js";

/** Where the files live in the repository. */
export const REFERENCE_DIR = "docs/skills/life-os/references";

const RAW_BASE =
  "https://raw.githubusercontent.com/EntangledQuantum/Life_OS/master";

/** `docs/skills/life-os/references/lifeos_day.md` */
export function referencePath(tool: string): string {
  return `${REFERENCE_DIR}/${tool}.md`;
}

/** The same file for an agent that has the network but not the clone. */
export function referenceUrl(tool: string): string {
  return `${RAW_BASE}/${referencePath(tool)}`;
}

/* ------------------------------------------------------------- formatting */

/** A spec as one line, because a table cell cannot hold a newline. */
function oneLine(spec: Spec): string {
  return specToTypeScript(spec, "").replace(/\s*\n\s*/g, " ");
}

/** Escape what would otherwise end a table cell. */
function cell(text: string): string {
  return text.replace(/\|/g, "\\|");
}

function parameterTable(fields: InFields): string[] {
  const lines = [
    "| Parameter | Type | Required | Notes |",
    "| --- | --- | --- | --- |",
  ];
  for (const [name, field] of Object.entries(fields)) {
    lines.push(
      `| \`${name}\` | \`${cell(oneLine(field.t))}\` | ${
        field.req ? "**yes**" : "no"
      } | ${cell(field.d ?? "")} |`,
    );
  }
  return lines;
}

const EFFECT_PROSE: Record<Effect, string> = {
  read: "`read` — touches nothing. Goals are not re-evaluated afterwards, because nothing can have changed.",
  derived:
    "`derived` — reads, but the services behind it roll the day over and refresh today's snapshot on the way through. That is bookkeeping the clock causes rather than something a caller chooses, and goals are re-checked afterwards because real rows may have moved.",
  write:
    "`write` — changes data. Goals are re-evaluated once when the call finishes, and anything newly met comes back in `goalsAwaitingCelebration`.",
};

/* ----------------------------------------------------------------- a file */

function header(spec: ToolSpec): string[] {
  return [
    `# \`${spec.name}\``,
    "",
    `Generated from the tool tables in \`apps/api/src/mcp/\`. **Do not edit by hand** — run \`pnpm --filter @life-os/api gen:tools-doc\` and commit the result; a test fails if this file and those tables disagree.`,
    "",
    `This is the whole definition of one tool: the prose, every parameter, the exact return shape, the interfaces it is written in terms of, and what it costs. The MCP description carries only the first line of it and a pointer here, so nothing on this page is paid for by a client that never makes this call.`,
    "",
    "---",
    "",
    spec.summary,
    "",
    ESSENTIALS[spec.name] ?? "",
  ];
}

/**
 * The interfaces this tool's own shapes reach, and nothing else.
 *
 * Per file rather than in one shared page, because the point of a directory is
 * that a reader loads what the thing they are doing needs. `lifeos_do` reaches
 * six; `lifeos_execute` declares all four callable tools, so it reaches every
 * one of them and its file is the long one. Both are generated from the same
 * table, so neither can describe a field the tool does not send.
 */
function declarationsFor(spec: ToolSpec): string[] {
  const reachable = collectToolShapes(spec);
  if (spec.name === "lifeos_execute") {
    // Its own output on top of the four signatures': the page declares
    // `ToolCall` because the page is where `calls` is explained.
    for (const name of buildStubParts().declares) reachable.add(name);
  }

  const names = [...reachable].filter((n) => SHAPES[n]).sort();
  if (!names.length) return [];

  const intro =
    spec.name === "lifeos_execute"
      ? `Every interface named above — ${names.length} of them, because a script can reach all four tools. Together with the signatures this is a self-contained declaration file: paste it in and the shapes are checked rather than guessed.`
      : `The ${names.length} interface${names.length === 1 ? "" : "s"} named in the return shape above: ${names
          .map((n) => `\`${n}\``)
          .join(", ")}. Generated from the same table as the \`outputSchema\`, so a field here is a field the tool actually sends.`;

  return [
    "## Type declarations",
    "",
    intro,
    "",
    "```ts",
    names.map((name) => shapeToTypeScript(name, SHAPES[name]!)).join("\n\n"),
    "```",
  ];
}

/** One tool's complete reference page. */
export function buildToolReference(spec: ToolSpec): string {
  const detail = spec.name === "lifeos_execute" ? executeDetail() : spec.detail;
  const lines: string[] = [
    ...header(spec),
    "",
    detail,
    "",
    "## Parameters",
    "",
    ...parameterTable(spec.input),
    "",
    "## Returns",
    "",
    "```ts",
    objectTypeScript(spec.output),
    "```",
    "",
    ...declarationsFor(spec),
    "",
    "## Effect",
    "",
    EFFECT_PROSE[spec.effect],
  ];

  // Flattened because the entries are paragraphs: the prose, the return type
  // and the declarations carry their own newlines.
  const text = lines
    .join("\n")
    .split("\n")
    // No run of blank lines, however the pieces happened to join.
    .reduce<string[]>((kept, line) => {
      if (line.trim() === "" && kept[kept.length - 1]?.trim() === "") return kept;
      kept.push(line);
      return kept;
    }, [])
    .join("\n")
    .trimEnd();
  return `${text}\n`;
}

/** Every file, keyed by the tool it documents — which is also its name. */
export function buildReferences(): Map<string, string> {
  return new Map(
    TOOL_SPECS.map((spec) => [spec.name, buildToolReference(spec)]),
  );
}

/** What a caller may ask for: one page per tool. */
export function referenceTools(): string[] {
  return TOOL_SPECS.map((spec) => spec.name);
}

/** One page, for a caller with MCP but no filesystem. */
export function referenceFor(tool: string): string | null {
  const spec = TOOL_SPECS.find((s) => s.name === tool);
  return spec ? buildToolReference(spec) : null;
}

/**
 * The pointer that ends a tool's published description.
 *
 * Both addresses, because an agent has one or the other: a clone to read, or a
 * network to fetch. And the MCP fallback, because an agent may have neither.
 */
export function referencePointer(name: string): string {
  return [
    `**Full reference: \`${referencePath(name)}\`**`,
    `— every parameter, the exact return shape, the interfaces it returns, worked examples.`,
    `Read that one file; nothing else in the skill repeats it.`,
    `Over the network: ${referenceUrl(name)}.`,
    `With no filesystem and no shell: \`lifeos_query {entity: "reference", tool: "${name}"}\` returns the same page.`,
  ].join(" ");
}
