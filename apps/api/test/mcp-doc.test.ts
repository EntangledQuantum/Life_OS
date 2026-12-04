import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import {
  REFERENCE_DIR,
  buildReferences,
  referenceFor,
  referencePath,
  referenceTools,
  referenceUrl,
} from "../src/mcp/reference.js";
import { TOOLS } from "../src/mcp/published.js";
import { TOOL_NAMES } from "../src/mcp/tools.js";

/**
 * The reference pages, and the promise the descriptions make about them.
 *
 * Every tool description now says "full reference:
 * docs/skills/life-os/references/lifeos_apply.md", and an agent opens that
 * file instead of being handed the detail unasked. That only works if the file
 * is there and is current — a page describing last month's return shape is
 * worse than no page, because an agent reads it and believes it. So the pages
 * are never written by hand, and these tests are what stops them drifting:
 *
 * - every committed page must be byte-for-byte what the generator produces, so
 *   editing the tables without regenerating fails here rather than in front of
 *   a user;
 * - the generator must still produce those bytes when it is run as a command,
 *   not only when a test calls into it;
 * - every description must name its own page, by both addresses;
 * - and the page the server serves to a shell-less agent must be the same
 *   bytes as the page on disk.
 */

const apiDir = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const root = path.resolve(apiDir, "../..");
const dir = path.join(root, REFERENCE_DIR);

/** A committed page, newlines normalised — git may have given it CRLF. */
function committed(tool: string): string {
  return fs
    .readFileSync(path.join(root, referencePath(tool)), "utf8")
    .replace(/\r\n/g, "\n");
}

describe("the generated reference pages", () => {
  it("is one generated file per tool, named for the tool", () => {
    /*
     * Scoped to the `lifeos_*` namespace, because the directory is shared.
     * `references/` is the skill's whole reference shelf: these generated tool
     * pages sit beside hand-written prose — cards, goals, art, webhooks — that
     * no table could produce, and SKILL.md points at both kinds the same way.
     *
     * The property worth protecting is narrower than "nothing else exists": a
     * generated page must not outlive the tool it documents. So the set of
     * `lifeos_*.md` files has to be exactly the tool table, which means a
     * renamed or deleted tool leaves an orphan and fails here. It also keeps
     * that prefix meaning "generated" — add `lifeos_tips.md` by hand and this
     * test asks which tool it belongs to.
     */
    const found = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".md") && f.startsWith("lifeos_"))
      .sort();
    assert.deepEqual(
      found,
      [...TOOL_NAMES].sort().map((name) => `${name}.md`),
      "the directory and the tool table disagree about what exists",
    );
    // The file name is the address, so it has to be exactly the tool name.
    for (const name of TOOL_NAMES) {
      assert.equal(referencePath(name), `${REFERENCE_DIR}/${name}.md`);
    }
  });

  it("matches the generator byte for byte", () => {
    /*
     * The one that catches a forgotten regeneration. Someone adds a field to a
     * shape; the schemas and the stub pick it up because they are generated at
     * runtime, and the page on disk still describes yesterday's shape.
     */
    for (const [tool, markdown] of buildReferences()) {
      assert.equal(
        committed(tool),
        markdown,
        `${referencePath(tool)} is out of date — run \`pnpm --filter @life-os/api gen:tools-doc\` and commit it`,
      );
    }
  });

  it("is what the generator writes when it is actually run", () => {
    /*
     * Not the same assertion as the one above. That compares the committed
     * files with an in-process build; this runs the script the way a person
     * would, into a throwaway directory, and proves the command still produces
     * those bytes — a generator that only works when a test calls it is not a
     * generator anyone can use.
     */
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "lifeos-doc-"));
    try {
      const said = execFileSync(
        process.execPath,
        // `--import tsx` because this project writes `./foo.js` to import
        // `foo.ts`; plain node cannot resolve that, and this is how the
        // package's own scripts are run.
        ["--import", "tsx", path.join(apiDir, "scripts/gen-tools-doc.mts"), out],
        { cwd: apiDir, encoding: "utf8" },
      );
      for (const tool of referenceTools()) {
        assert.match(said, new RegExp(`${tool}\\.md: \\d+ lines, \\d+ bytes`));
        const written = fs
          .readFileSync(path.join(out, `${tool}.md`), "utf8")
          .replace(/\r\n/g, "\n");
        assert.equal(written, committed(tool), `${tool}.md differs when generated`);
      }
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });

  it("gives every page the parts a caller came for", () => {
    for (const tool of referenceTools()) {
      const page = committed(tool);
      assert.ok(page.startsWith(`# \`${tool}\``), `${tool}: wrong title`);
      assert.match(page, /\*\*Do not edit by hand\*\*/, `${tool}: no warning`);
      assert.match(page, /^## Parameters$/m, `${tool}: no parameters`);
      assert.match(page, /^## Returns$/m, `${tool}: no return shape`);
      assert.match(page, /^## Type declarations$/m, `${tool}: no declarations`);
      assert.match(page, /^## Effect$/m, `${tool}: no effect`);
      assert.match(page, /^\| Parameter \| Type \| Required \| Notes \|$/m);
      assert.ok(!page.includes("\n\n\n"), `${tool}: a run of blank lines`);
      assert.ok(page.endsWith("\n"), `${tool}: no trailing newline`);
    }
  });

  it("declares on each page every interface that page names", () => {
    /*
     * The pages are per tool so that nobody loads twenty-five interfaces to
     * complete a habit — which means each page has to carry the ones it does
     * name. An undeclared `Visibility` is the same failure as a wrong field:
     * the reader fills the gap with a guess.
     */
    for (const tool of referenceTools()) {
      const page = committed(tool);
      const code = page
        .split(/```/)
        .filter((_, i) => i % 2 === 1) // the fenced blocks only
        .join("\n")
        .replace(/\/\*\*[\s\S]*?\*\//g, ""); // and not their doc comments
      const declared = new Set(
        [...code.matchAll(/^(?:interface|type|declare function) (\w+)/gm)].map(
          (m) => m[1]!,
        ),
      );
      const referenced = new Set(
        [...code.matchAll(/[:|<]\s*([A-Z]\w+)/g)].map((m) => m[1]!),
      );
      // `QueryEntity` is a derived alias, `E` its type parameter, `Record` the
      // language's own.
      const builtin = new Set(["QueryEntity", "E", "Record"]);
      const missing = [...referenced].filter(
        (name) => !declared.has(name) && !builtin.has(name),
      );
      assert.deepEqual(missing, [], `${tool}: names interfaces it never declares`);
      // And nothing bare: `object` or `any` would throw away the point.
      assert.ok(!/: object\b/.test(code), `${tool}: a bare object`);
      assert.ok(!/: any\b/.test(code), `${tool}: a bare any`);
    }
  });

  it("keeps lifeos_execute's page self-contained for a script author", () => {
    const page = committed("lifeos_execute");
    for (const name of ["lifeos_day", "lifeos_do", "lifeos_query", "lifeos_apply"]) {
      assert.ok(
        page.includes(`declare function ${name}`),
        `${name} is callable from a script but not declared on its page`,
      );
    }
    assert.ok(
      !page.includes("declare function lifeos_execute"),
      "no recursion into the sandbox",
    );
    // The lie this test exists for: `lifeos_query` returns its rows under
    // `result`, and once said otherwise.
    assert.match(page, /result: QueryResult\[E\];/);
    assert.match(page, /declare function call_tool/);
  });
});

describe("the pointers in the descriptions", () => {
  it("name the tool's own page, by both addresses", () => {
    for (const tool of TOOLS) {
      assert.ok(
        tool.description.includes(`\`${referencePath(tool.name)}\``),
        `${tool.name}'s description does not name its page`,
      );
      // Both, because an agent has a clone or a network, not both.
      assert.ok(
        tool.description.includes(referenceUrl(tool.name)),
        `${tool.name}: no raw URL`,
      );
      // And no other tool's page, which would send a reader to the wrong file.
      for (const other of TOOL_NAMES.filter((n) => n !== tool.name)) {
        assert.ok(
          !tool.description.includes(referencePath(other)),
          `${tool.name}'s description points at ${other}'s page`,
        );
      }
    }
  });

  it("offer the no-filesystem path by name", () => {
    for (const tool of TOOLS) {
      assert.ok(
        tool.description.includes(
          `lifeos_query {entity: "reference", tool: "${tool.name}"}`,
        ),
        `${tool.name}: an agent with no shell is left without a way in`,
      );
    }
  });

  it("carry no line numbers, because the file name is the address", () => {
    for (const tool of TOOLS) {
      assert.ok(
        !/\blines? \d+/.test(tool.description),
        `${tool.name}: a line reference that can go stale`,
      );
    }
  });
});

describe('lifeos_query {entity:"reference"}', () => {
  it("serves exactly the committed page", () => {
    // The fallback and the files must not be two sources.
    for (const tool of referenceTools()) {
      assert.equal(
        referenceFor(tool),
        committed(tool),
        `${tool}: the served page is not the committed one`,
      );
    }
  });

  it("has nothing for a name that is not a tool", () => {
    assert.equal(referenceFor("lifeos_nope"), null);
    assert.equal(referenceFor("types"), null);
  });
});
