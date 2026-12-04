/**
 * Docs shipped on GitHub Pages. Raw markdown is imported from the repo
 * `docs/` folder at build time — the files stay the source of truth.
 */
import lifeOs from "@docs/LIFE_OS.md?raw";
import setup from "@docs/AGENT_SETUP.md?raw";
import upgrade from "@docs/AGENT_UPGRADE.md?raw";
import api from "@docs/API.md?raw";
import sync from "@docs/SYNC.md?raw";
import network from "@docs/NETWORK.md?raw";
import database from "@docs/DATABASE.md?raw";
import skill from "@docs/skills/life-os/SKILL.md?raw";
import hooks from "@docs/AGENT_HOOKS.md?raw";
import log from "@docs/development_log.md?raw";

export type DocGroup = "Start" | "API" | "Agent" | "Project";

export type DocPage = {
  slug: string;
  title: string;
  group: DocGroup;
  file: string;
  description: string;
  markdown: string;
};

/**
 * Changelogs are discovered, not listed.
 *
 * `docs/AGENT_UPGRADE.md` promises that adding a release means adding one file
 * to `docs/changelog/` and touching nothing else. A hand-written entry per
 * changelog here would quietly break that promise: the file would be correct on
 * GitHub, where agents read it, and missing from the docs site, where people
 * do. A relative pattern rather than the `@docs` alias because `import.meta.glob`
 * takes a literal it can resolve at build time.
 */
const CHANGELOG_SOURCES = import.meta.glob("../../../../docs/changelog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** `3.0.10` sorts above `3.0.9`, which a string comparison gets wrong. */
function compareVersionsDesc(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/*
 * The one-liner comes from the file's own "**What changed:**" opening, so the
 * description cannot drift from the changelog the way a copy here would.
 */
function changelogDescription(markdown: string, version: string): string {
  const match = /\*\*What changed:\*\*\s*([\s\S]*?)(?:\n\n|$)/.exec(markdown);
  const sentence = match?.[1]?.replace(/\s+/g, " ").replace(/\*\*/g, "").trim();
  if (!sentence) return `What changed coming into ${version}.`;
  const firstSentence = /^(.*?[.!?])(\s|$)/.exec(sentence)?.[1] ?? sentence;
  return firstSentence.length > 160 ? `${firstSentence.slice(0, 157)}...` : firstSentence;
}

/**
 * The skill's reference files are discovered the same way, and for the same
 * reason.
 *
 * A skill is a directory: `SKILL.md` is the entry point an agent host indexes,
 * and `references/` holds the per-tool and per-topic detail it loads only when
 * it needs that one thing. Five of those files are *generated* from the MCP
 * tool tables, so a hand-written entry per file here would go stale the moment
 * a tool gains a parameter — and the docs site would be the last place anyone
 * noticed.
 */
const SKILL_REFERENCE_SOURCES = import.meta.glob(
  "../../../../docs/skills/life-os/references/*.md",
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** The file's own `# Heading`, so the nav cannot disagree with the page. */
function firstHeading(markdown: string, fallback: string): string {
  return /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? fallback;
}

/** The sentence under that heading — every reference file opens with one. */
function firstParagraph(markdown: string, fallback: string): string {
  const body = markdown.replace(/^#\s+.+$/m, "").replace(/^\s+/, "");
  const para = body.split(/\n\s*\n/)[0]?.replace(/\s+/g, " ").trim();
  if (!para) return fallback;
  const sentence = /^(.*?[.!?])(\s|$)/.exec(para)?.[1] ?? para;
  return sentence.length > 160 ? `${sentence.slice(0, 157)}...` : sentence;
}

const SKILL_REFERENCE_DOCS: DocPage[] = Object.entries(SKILL_REFERENCE_SOURCES)
  .map(([path, markdown]) => {
    const name = path.split("/").pop()?.replace(/\.md$/, "") ?? path;
    return {
      slug: `skill-${name.replace(/_/g, "-")}`,
      title: firstHeading(markdown, name),
      group: "Agent" as const,
      file: `docs/skills/life-os/references/${name}.md`,
      description: firstParagraph(markdown, "Part of the life-os skill."),
      markdown,
      name,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(({ name: _name, ...page }) => page);

const CHANGELOG_DOCS: DocPage[] = Object.entries(CHANGELOG_SOURCES)
  .map(([path, markdown]) => {
    const version = path.split("/").pop()?.replace(/\.md$/, "") ?? path;
    return {
      slug: `changelog-${version.replace(/\./g, "-")}`,
      title: `Changelog ${version}`,
      group: "Start" as const,
      file: `docs/changelog/${version}.md`,
      description: changelogDescription(markdown, version),
      markdown,
      version,
    };
  })
  .sort((a, b) => compareVersionsDesc(a.version, b.version))
  .map(({ version: _version, ...page }) => page);

export const DOCS: DocPage[] = [
  {
    slug: "overview",
    title: "Overview",
    group: "Start",
    file: "docs/LIFE_OS.md",
    description: "What Life OS is, and the contracts it will not break.",
    markdown: lifeOs,
  },
  {
    slug: "setup",
    title: "Set it up",
    group: "Start",
    file: "docs/AGENT_SETUP.md",
    description:
      "Fresh install: install, connect, interview, configure — addressed to an agent.",
    markdown: setup,
  },
  {
    slug: "upgrade",
    title: "Upgrade",
    group: "Start",
    file: "docs/AGENT_UPGRADE.md",
    description:
      "Already running Life OS? Which changelogs apply to the version you are on, and in what order.",
    markdown: upgrade,
  },
  ...CHANGELOG_DOCS,
  {
    slug: "api",
    title: "HTTP API",
    group: "API",
    file: "docs/API.md",
    description: "Endpoints, headers, protocol version, pairing, tasks, webhooks.",
    markdown: api,
  },
  {
    slug: "sync",
    title: "Sync protocol",
    group: "API",
    file: "docs/SYNC.md",
    description:
      "Protocol 4, in full: the cursor, collections, tombstones, assets, push.",
    markdown: sync,
  },
  {
    slug: "network",
    title: "Network & security",
    group: "API",
    file: "docs/NETWORK.md",
    description: "LAN bind, CORS, tokens, tunnels — how a phone reaches the API.",
    markdown: network,
  },
  {
    slug: "database",
    title: "Database",
    group: "API",
    file: "docs/DATABASE.md",
    description: "One SQLite file, migrations, backups, what never gets committed.",
    markdown: database,
  },
  {
    slug: "skill",
    title: "Agent skill",
    group: "Agent",
    file: "docs/skills/life-os/SKILL.md",
    description:
      "The entry point: five tools, the two-noun model, the rules, the nightly check-in.",
    markdown: skill,
  },
  ...SKILL_REFERENCE_DOCS,
  {
    slug: "hooks",
    title: "Agent hooks",
    group: "Agent",
    file: "docs/AGENT_HOOKS.md",
    description: "Start Life OS with the gateway so the phone is never talking to air.",
    markdown: hooks,
  },
  {
    slug: "log",
    title: "Development log",
    group: "Project",
    file: "docs/development_log.md",
    description: "How the product got here. Read it if you are extending it.",
    markdown: log,
  },
];

export const DOC_GROUPS: DocGroup[] = ["Start", "API", "Agent", "Project"];

export function docBySlug(slug: string | undefined): DocPage {
  return DOCS.find((d) => d.slug === slug) ?? DOCS[0];
}

/**
 * A markdown link inside a doc, resolved to the slug that serves that file.
 *
 * Matched against the catalog's own `file` values rather than a hand-kept map,
 * so a doc that is discovered (a changelog, a skill reference) is linkable the
 * moment it exists. The href is matched by its tail because the docs write
 * relative links from wherever they sit — `references/art.md` from the skill,
 * `../../../API.md` from inside `references/`, both naming the same files.
 */
export function docSlugForFile(href: string): string | null {
  const cleaned = href
    .split("#")[0]
    .replace(/^\.\//, "")
    .replace(/^(?:\.\.\/)+/, "");
  if (!cleaned.endsWith(".md")) return null;
  const hit = DOCS.find((d) => d.file === cleaned || d.file.endsWith(`/${cleaned}`));
  return hit?.slug ?? null;
}

export function stripFrontmatter(markdown: string): string {
  if (!markdown.startsWith("---")) return markdown;
  const end = markdown.indexOf("\n---", 3);
  if (end < 0) return markdown;
  return markdown.slice(end + 4).replace(/^\s+/, "");
}
