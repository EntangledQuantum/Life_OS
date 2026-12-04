/**
 * Write the tool reference: one file per tool under
 * `docs/skills/life-os/references/`.
 *
 * Run it after changing anything in `src/mcp/tools.ts` or `src/mcp/shapes.ts`
 * and commit the result. These are published artifacts an agent opens by name,
 * not build output; `test/mcp-doc.test.ts` fails if a committed copy and the
 * tables disagree, so forgetting this is caught rather than shipped.
 *
 * Takes an optional directory to write to instead of the committed one, which
 * is how the test runs it for real without touching the repository.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REFERENCE_DIR, buildReferences } from "../src/mcp/reference.js";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../../..");
const outDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, REFERENCE_DIR);

fs.mkdirSync(outDir, { recursive: true });

for (const [tool, markdown] of buildReferences()) {
  const file = path.join(outDir, `${tool}.md`);
  fs.writeFileSync(file, markdown, "utf8");
  console.log(
    `${REFERENCE_DIR}/${tool}.md: ${markdown.split("\n").length - 1} lines, ` +
      `${Buffer.byteLength(markdown, "utf8")} bytes`,
  );
}
