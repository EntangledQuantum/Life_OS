import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Bot,
  CalendarClock,
  Check,
  Copy,
  Database,
  Download,
  Flag,
  Github,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Moon,
  Plug,
  Smartphone,
  Sparkles,
  Terminal,
  Trophy,
  Webhook,
  Zap,
} from "lucide-react";
import { GROWTH_STYLES, type GrowthStyle } from "@life-os/shared";
import { DayGraphic } from "@/components/graphics/DayGraphic";
import {
  CodeBlock,
  Reveal,
  SectionHeading,
} from "@/components/landing/Reveal";
import { LayersStack } from "@/components/landing/LayersStack";
import { HeroDayMock } from "@/components/landing/HeroDayMock";
import {
  AgentFlowDiagram,
  TimelineArt,
  VsYesterdayArt,
  XpPoolDiagram,
} from "@/components/landing/illustrations";
import {
  AGENT_ONE_LINER,
  AGENT_SETUP_URL,
  AGENT_UPGRADE_ONE_LINER,
  AGENT_UPGRADE_URL,
  ANDROID_APK_URL,
  asset,
  IS_PAGES,
  REPO_URL,
} from "@/lib/deploy";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "The day" },
  { href: "#goals", label: "Goals" },
  { href: "#app", label: "App" },
  { href: "#start", label: "Quick start" },
];

export function LandingPage() {
  return (
    <div className="relative min-h-screen">
      <Background />
      <Nav />
      <main className="relative z-10">
        <Hero />
        <HowItWorks />
        <Features />
        <GoalsSection />
        <GrowthSection />
        <XpSection />
        <DatabaseSection />
        <AppSection />
        <QuickStart />
        <Webhooks />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}

/* ------------------------------------------------------------- background */

function Background() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="app-aurora app-aurora-a" />
      <div className="app-aurora app-aurora-b" />
      <div className="app-aurora app-aurora-c" />
      <div className="app-grid-lines" />
      <div className="app-grain" />
      <div className="app-vignette" />
    </div>
  );
}

/* -------------------------------------------------------------------- nav */

/**
 * One call to action, everywhere: Get started, pointing at the quick start.
 * There used to be a second "See the agent setup" button beside it, back when
 * running the server and briefing the agent were two separate sections. They
 * are one section now, so it is one button.
 */
function PrimaryCta({ className }: { className?: string }) {
  return (
    <a href="#start" className={cn("btn", className)}>
      Manual setup <ArrowRight className="h-4 w-4" />
    </a>
  );
}

/**
 * The two sentences, and which one is yours.
 *
 * Setting Life OS up *is* an agent task — installing it, running it as a
 * service, and being interviewed about your day is more than a Get Started
 * button can carry. So the page hands over the sentence that starts that, and
 * a link to read what the agent will be told before you let it run.
 *
 * There are two of them because the single sentence silently assumed a fresh
 * machine. 3.0 answers `426` to every 2.x client, so the moment an existing
 * server upgrades, the app on that person's phone stops working until the new
 * APK is on it — which is an ordering problem, and the whole subject of the
 * second document. Someone who already runs Life OS must not be handed the
 * install sentence, so the choice is made here, on two labelled tabs, rather
 * than left to a line of small print they are expected to notice.
 */
const SETUP_PATHS = [
  {
    key: "fresh",
    tab: "New install",
    heading: "Give this to your agent",
    line: AGENT_ONE_LINER,
    doc: AGENT_SETUP_URL,
    note: "It installs Life OS, runs it as a service, connects over MCP, interviews you about your actual day, and schedules its own nightly check-in.",
  },
  {
    key: "upgrade",
    tab: "Already running it",
    heading: "Upgrading",
    line: AGENT_UPGRADE_ONE_LINER,
    doc: AGENT_UPGRADE_URL,
    /*
     * No version here either, and nothing release-specific. This said "both
     * migrations" and promised the app would reach the phone before the server
     * moved — true of the jump to 3.0, and wrong for every upgrade since that
     * ships no migration and needs no reinstall. What is always true is the
     * shape: work out the version, read the changelogs that apply, do them in
     * order.
     */
    note: "It works out which version you are on, backs up, then does only the changelogs between you and current, in order. Some releases move your phone app too; it tells you when that applies. Nothing is wiped and you never re-pair.",
  },
] as const;

function SetupBox({ className }: { className?: string }) {
  const [path, setPath] = useState<(typeof SETUP_PATHS)[number]["key"]>("fresh");
  const [copied, setCopied] = useState(false);
  const active = SETUP_PATHS.find((p) => p.key === path) ?? SETUP_PATHS[0];

  async function copy() {
    try {
      await navigator.clipboard.writeText(active.line);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the text is selectable, which is the fallback */
    }
  }

  return (
    <div
      className={cn(
        "max-w-xl rounded-2xl border border-[var(--accent)]/25 bg-[var(--accent)]/[0.05] p-4",
        className,
      )}
    >
      <div
        role="tablist"
        aria-label="Which setup is yours"
        className="flex gap-1 rounded-xl border border-white/[0.07] bg-black/20 p-1"
      >
        {SETUP_PATHS.map((p) => (
          <button
            key={p.key}
            type="button"
            role="tab"
            aria-selected={p.key === path}
            onClick={() => {
              setPath(p.key);
              setCopied(false);
            }}
            className={cn(
              "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              p.key === path
                ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                : "text-[var(--faint)] hover:text-[var(--text)]",
            )}
          >
            {p.tab}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{active.heading}</h3>
        <a
          href={active.doc}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-[var(--accent)] hover:underline"
        >
          Read what it says first →
        </a>
      </div>

      <div className="mt-3 flex items-stretch gap-2">
        <code className="min-w-0 flex-1 select-all rounded-lg bg-black/30 px-3 py-2.5 font-mono text-[11px] leading-relaxed break-all text-[var(--muted)]">
          {active.line}
        </code>
        <button
          type="button"
          onClick={copy}
          className="btn shrink-0 self-start px-3 py-2.5"
          aria-label={
            path === "fresh"
              ? "Copy the setup command"
              : "Copy the upgrade command"
          }
        >
          {copied ? (
            <Check className="h-4 w-4 text-[#34D399]" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-[var(--faint)]">
        {active.note}
      </p>
    </div>
  );
}

/**
 * Direct APK download. Points at `releases/latest/...`, so publishing a new
 * build updates it without touching this page.
 */
function AndroidDownload({ className }: { className?: string }) {
  return (
    <a href={ANDROID_APK_URL} className={cn("btn", className)}>
      <Download className="h-4 w-4" /> Android app
      <span className="text-[11px] text-[var(--faint)]">beta</span>
    </a>
  );
}

/** Only meaningful when the app is actually being served next to the API. */
function DashboardLink({ className }: { className?: string }) {
  if (IS_PAGES) return null;
  return (
    <Link to="/app" className={cn("btn", className)}>
      Open dashboard <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.05] bg-[oklch(7%_0.01_260_/_0.72)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3.5">
        <a href="#top" className="flex shrink-0 items-center gap-2.5">
          <img src={asset("icon.png?v=3")} alt="" className="h-9 w-9" />
          <span className="text-lg font-bold tracking-tight">LIFE OS</span>
        </a>

        <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] transition-colors hover:bg-white/[0.05] hover:text-[var(--text)]"
            >
              {item.label}
            </a>
          ))}
          <Link
            to="/docs"
            className="rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] transition-colors hover:bg-white/[0.05] hover:text-[var(--text)]"
          >
            Docs
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="btn px-3 py-2"
            aria-label="View source on GitHub"
          >
            <Github className="h-4 w-4" />
          </a>
          <PrimaryCta />
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------- hero */

/** Words cycled after "Let AI agent manage your" on the landing headline. */
const MANAGED_WORDS = [
  "life",
  "habits",
  "health",
  "study",
  "goals",
  "sleep",
] as const;

/**
 * Swaps one accent word in place so the headline stays put while the focus
 * rotates. Reduced-motion users get a fixed "life".
 */
function RotatingManagedWord() {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const id = window.setInterval(() => {
      setIndex((n) => (n + 1) % MANAGED_WORDS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [reduceMotion]);

  const word = MANAGED_WORDS[index];

  return (
    <span className="relative inline-grid text-left align-baseline text-[var(--accent)]">
      {/* Widest word holds the slot so the line does not reflow on each swap. */}
      <span className="invisible col-start-1 row-start-1" aria-hidden>
        habits
      </span>
      {reduceMotion ? (
        <span className="col-start-1 row-start-1">life</span>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={word}
            className="col-start-1 row-start-1"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {word}
          </motion.span>
        </AnimatePresence>
      )}
    </span>
  );
}

function Hero() {
  return (
    <section id="top" className="mx-auto max-w-[1400px] px-5 pb-20 pt-16 sm:pt-24">
      <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
        <motion.div
          className="lg:col-span-5"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* text-balance keeps the two clauses from breaking on a stray word */}
          <h1
            className="text-[2.6rem] font-extrabold leading-[1.1] tracking-tight text-balance sm:text-5xl lg:text-[3.1rem]"
            aria-label="Let AI agent manage your life, habits, health, study, goals, and sleep"
          >
            Let AI agent manage your <RotatingManagedWord />
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--muted)]">
            Track habits, study sessions, sleep, and self-improvement in one
            place. Your agent builds the structure — which habits, what today
            looks like, what they are worth — and keeps adjusting it. You just
            tap to complete.
          </p>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--faint)]">
            Runs on your own machine. Open source, no account, no subscription.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <PrimaryCta className="px-6 py-3 text-base" />
            <AndroidDownload className="px-6 py-3 text-base" />
            <DashboardLink className="px-6 py-3 text-base" />
          </div>

          <SetupBox className="mt-12" />
        </motion.div>

        <motion.div
          className="lg:col-span-7"
          initial={{ opacity: 0, y: 28, rotateX: 6 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="float-slow">
            <HeroDayMock className="w-full" />
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- how it works */

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="How it fits together"
        title="Two layers, one job each"
        lede="Most systems collapse because one tool tries to be your tracker and your planner at once, and you end up maintaining the tool. Life OS only holds what you did. Deciding what you should do is your agent's job."
      />

      <div className="mt-14 grid items-start gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <LayersStack />
        </div>

        <div className="space-y-5 lg:col-span-5">
          {[
            {
              icon: Layers,
              title: "Separation that actually holds",
              body: "Every habit tick, task and XP award lives in one SQLite file on your machine. No account, no cloud, no sync — and nothing to cancel.",
            },
            {
              icon: Bot,
              title: "You are not maintaining a system",
              body: "Habits, tomorrow's schedule, what you are reading, XP weights, goals, themes — all set by your agent. No settings archaeology, no rebuilding your tracker every month.",
            },
            {
              icon: Moon,
              title: "Built for a night-owl day",
              body: "The day boundary is configurable and defaults to 04:00, so a 1am study session counts toward the day you were actually awake for.",
            },
          ].map((item, i) => (
            <Reveal key={item.title} delay={i * 80}>
              <div className="panel flex gap-4 p-5">
                <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                <div>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                    {item.body}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- features */

const FEATURE_ROWS = [
  {
    eyebrow: "Today",
    title: "The day is the list",
    body: "Habits and scheduled work are one list, in time order. Each row is a card — background art your agent chose, an icon, a streak, the slot it belongs to. Tick it where it sits. Agent cards sit under the day, two across, not on top of it. The timeline is still there when you want the ribbon: behind the now-marker is what you actually did; ahead of it, only the plan.",
    art: TimelineArt,
  },
  {
    eyebrow: "Improvement pulse",
    title: "You versus yesterday. Nothing else.",
    body: "Efficiency is today's XP over today's target. Improvement is the difference from yesterday, in plain percentage points. There are no levels, no ranks, and nobody else on the screen.",
    art: VsYesterdayArt,
    flip: true,
  },
];

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="What you actually see"
        title="A dashboard that shows the day, not a scoreboard"
        lede="Open layout, no card clutter, no guilt. Every element answers a question you asked at that moment."
      />

      <div className="mt-16 space-y-20">
        {FEATURE_ROWS.map((row) => (
          <Reveal key={row.title}>
            <div
              className={cn(
                "grid items-center gap-10 lg:grid-cols-2",
                row.flip && "lg:[&>*:first-child]:order-2",
              )}
            >
              <div className="panel p-6 sm:p-8">
                <row.art className="w-full" />
              </div>
              <div>
                <p className="section-eyebrow">{row.eyebrow}</p>
                <h3 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                  {row.title}
                </h3>
                <p className="mt-4 leading-relaxed text-[var(--muted)]">
                  {row.body}
                </p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>

      <div className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Zap,
            title: "One-tap complete",
            body: "Tap, get XP, undo if you misfired. Streaks are forgiving — history is preserved, never punished.",
          },
          {
            icon: CalendarClock,
            title: "Real elapsed time",
            body: "Start a study block, complete it, and the actual duration is logged — not the time you planned.",
          },
          {
            icon: Sparkles,
            title: "Celebrations you control",
            body: "Full, minimal, or off. Four accent themes. Reduced-motion respected throughout.",
          },
          {
            icon: HardDrive,
            title: "Yours on disk",
            body: "One SQLite file. No account, no cloud, no telemetry. Export the lot as JSON whenever you like.",
          },
        ].map((f, i) => (
          <Reveal key={f.title} delay={i * 60}>
            <div className="panel h-full p-5">
              <f.icon className="mb-3 h-5 w-5 text-[var(--accent)]" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                {f.body}
              </p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------- goals & achievements */

function GoalsSection() {
  return (
    <section id="goals" className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="Goals and achievements"
        title="A ladder, not a switch — with pictures your agent chose"
        lede="A goal used to be met or not. That cannot describe “read 12 books” against “read 50”. Now one goal is a ladder of rungs, each with its own condition, words, art, and celebration. The agent writes the counters it measures against. You just keep showing up."
      />

      <div className="mt-14 grid items-stretch gap-10 lg:grid-cols-2">
        <Reveal>
          <div className="space-y-3">
            <GoalCardPreview
              image="landing/habit-book.jpg"
              icon="landing/habit-book.jpg"
              title="A Game of Thrones"
              pct="31%"
              rungs={[
                { label: "The Wall", done: true },
                { label: "The Red Keep", done: false },
                { label: "The Iron Throne", done: false },
              ]}
              body="Companion reading that protects the morning. The book ends; the habit does not."
            />
            <GoalCardPreview
              image="landing/goal-library.jpg"
              icon="landing/goal-library.jpg"
              title="Literary pages"
              pct="14%"
              rungs={[
                { label: "Thousand", done: false },
                { label: "Two thousand", done: false },
                { label: "Library", done: false },
              ]}
              body="The long reading arc. Volume done honestly, with a picture that is actually a library."
            />
          </div>
        </Reveal>

        <div className="space-y-4">
          {[
            {
              icon: Flag,
              title: "Rungs, not a single bar",
              body: "Up to five rungs on one goal, bottom first. A higher rung implies every lower one. The goal finishes at the top; everything below fires as a tier, so hitting Gold is not the same as finishing.",
            },
            {
              icon: Sparkles,
              title: "Counters the agent invents",
              body: "Books read, pages, reviews graded, kilometres — agent properties are custom tracking variables the agent writes and the goal conditions read. The dashboard does not decide what is worth counting.",
            },
            {
              icon: ImageIcon,
              title: "Art and celebration themes",
              body: "Habits, goals, and rungs take the same two picture slots a card does: a square icon and a 3:2 background under a scrim. Six celebration themes, same on phone and web. The agent picks the feeling, not the hex codes.",
            },
            {
              icon: Trophy,
              title: "Read-only on purpose",
              body: "You do not create goals in the UI. Deciding what to want is the executive-function tax Life OS removes. The agent interviews you, then writes the ladder.",
            },
          ].map((item, i) => (
            <Reveal key={item.title} delay={i * 70}>
              <div className="panel flex gap-4 p-5">
                <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                <div>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                    {item.body}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function GoalCardPreview({
  image,
  icon,
  title,
  pct,
  rungs,
  body,
}: {
  image: string;
  icon: string;
  title: string;
  pct: string;
  rungs: { label: string; done: boolean }[];
  body: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.08]">
      <img
        src={asset(image)}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-[oklch(10%_0.02_260)]/70" />
      <div className="relative p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={asset(icon)}
              alt=""
              className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/15"
            />
            <div>
              <p className="text-lg font-bold">{title}</p>
              <p className="text-xs text-white/45">Active</p>
            </div>
          </div>
          <p className="font-mono text-lg font-semibold text-[var(--accent)]">
            {pct}
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[var(--accent)]"
            style={{ width: pct }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {rungs.map((r) => (
            <span
              key={r.label}
              className={cn(
                "rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                r.done
                  ? "border-[var(--accent)]/40 text-[var(--accent)]"
                  : "border-white/15 text-white/45",
              )}
            >
              {r.label}
            </span>
          ))}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-white/70">{body}</p>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- growth meter */

/**
 * Six habits closing in order as the slider moves, so the petals fill the way
 * they would over a real day rather than all at once.
 */
function demoHabits(pct: number) {
  const colors = ["#5B8CFF", "#34D399", "#A78BFA", "#FBBF24", "#F472B6", "#22D3EE"];
  return colors.map((color, i) => ({
    id: `demo-${i}`,
    completedToday: pct >= ((i + 1) / colors.length) * 100 - 8,
    themeColor: color,
  })) as never;
}

/** Four weeks of plausible history, so the rings have something to say. */
function demoHistory(pct: number) {
  return Array.from({ length: 28 }, (_, i) =>
    Math.max(0, Math.min(100, pct * (0.45 + (i / 28) * 0.6))),
  );
}

function GrowthSection() {
  const [pct, setPct] = useState(64);
  const [style, setStyle] = useState<GrowthStyle>("bloom");

  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="The day, drawn"
        title="What you did, which of your habits did it, and how long you have kept it up"
        lede="A petal per habit, filled when you close it. A core for today against today's target. Rings behind for the weeks already kept — the part that accumulates. Drag the slider."
      />

      <Reveal className="mt-12">
        <div className="panel panel-accent grid items-center gap-10 p-8 lg:grid-cols-2">
          <div className="flex justify-center">
            <DayGraphic
              style={style}
              efficiencyPct={pct}
              habits={demoHabits(pct)}
              agenda={[]}
              history={demoHistory(pct)}
              dayProgress={pct / 100}
              className="h-64 w-64 text-[var(--muted)]"
            />
          </div>

          <div className="space-y-6">
            <div>
              <label
                htmlFor="growth-demo"
                className="mb-2 block font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--faint)]"
              >
                Today's efficiency — {Math.round(pct)}%
              </label>
              <input
                id="growth-demo"
                type="range"
                min={0}
                max={100}
                value={pct}
                onChange={(e) => setPct(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </div>

            <div>
              <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--faint)]">
                Style
              </p>
              <div className="flex gap-2">
                {GROWTH_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStyle(s)}
                    className={cn(
                      "rounded-full px-4 py-1.5 text-sm capitalize transition-colors",
                      style === s
                        ? "bg-[var(--accent)] font-medium text-[oklch(12%_0.02_260)]"
                        : "bg-white/[0.05] text-[var(--muted)] hover:bg-white/[0.1]",
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[var(--muted)]">
              Your agent can switch this at any time with a single{" "}
              <code className="font-mono text-xs text-[var(--text)]">
                PATCH /gamification/config
              </code>
              . It is deliberately not called a water meter — that name belongs
              to the habit where you actually drink water.
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ---------------------------------------------------------------- agents */

/* -------------------------------------------------------------------- XP */

function XpSection() {
  return (
    <section id="xp" className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="The XP system"
        title="A fixed pool, re-sliced — never inflated"
        lede="Most habit apps let your daily score balloon as you add habits, so 100% stops meaning anything. Life OS fixes the pool and divides it by weight. Adding a habit changes the slices, not the size of the pie."
      />

      <Reveal className="mt-12">
        <div className="panel p-6 sm:p-10">
          <XpPoolDiagram className="mx-auto w-full max-w-2xl" />
        </div>
      </Reveal>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          {
            k: "The pool",
            v: "dailyXpTarget",
            body: "Defaults to 200. Only your agent changes it, via the gamification config. Nothing else can inflate it.",
          },
          {
            k: "The slices",
            v: "xpWeight → baseXp",
            body: "Each active habit gets a share proportional to its weight. Create, delete, or reweight a habit and everything rebalances.",
          },
          {
            k: "The bonuses",
            v: "extraXp",
            body: "Cards, quests, achievements, and agent tasks award XP on top of the pool — which is how a great day can pass 100%.",
          },
        ].map((c, i) => (
          <Reveal key={c.k} delay={i * 70}>
            <div className="panel h-full p-5">
              <p className="section-eyebrow">{c.k}</p>
              <p className="mt-2 font-mono text-sm text-[var(--accent)]">{c.v}</p>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
                {c.body}
              </p>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-8">
        <div className="panel p-5 font-mono text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
          <div>
            efficiency<span className="text-[var(--faint)]"> = </span>
            todayXp <span className="text-[var(--faint)]">/</span> dailyXpTarget
          </div>
          <div className="mt-1">
            improvement<span className="text-[var(--faint)]"> = </span>
            todayEfficiency <span className="text-[var(--faint)]">−</span>{" "}
            yesterdayEfficiency
          </div>
          <div className="mt-3 text-[var(--faint)]">
            {"// no levels, no ranks, no other people in the maths"}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* -------------------------------------------------------------- webhooks */

/**
 * Webhooks get their own section because the grid could not carry the point.
 * "We post to a URL" is not interesting; "your agent stops polling and starts
 * being told" is the whole feature.
 */
function Webhooks() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="Webhooks"
        title="Your agent gets told, instead of asking"
        lede="Without this, an agent that wants to know when you finish something has two options: ask every few minutes, or find out tomorrow. Neither is good. So Life OS can push."
      />

      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Per item, not global",
            body: "The agent sets webhookOnComplete when it creates the thing. A daily water habit does not need to wake anything up; the chapter you have been stuck on for a week might.",
          },
          {
            title: "Signed, and retried",
            body: "Hermes gets an HMAC over the timestamp and body; OpenClaw gets a bearer token. Failures are recorded with the response and retried three times, so a webhook is not something you find out was broken a month later.",
          },
          {
            title: "Interactions too",
            body: "If the agent put a slider on a card, it can subscribe to the answer. You move it, the agent hears the number, and the card stays where it is.",
          },
        ].map((w, i) => (
          <Reveal key={w.title} delay={i * 70}>
            <div className="panel h-full p-5">
              <Webhook className="h-5 w-5 text-[var(--accent)]" />
              <h3 className="mt-3 font-semibold">{w.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                {w.body}
              </p>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-8">
        <CodeBlock
          code={`// what lands on your agent when something is completed
POST https://your-agent/hooks/lifeos
X-Webhook-Signature-V2: <hmac-sha256 of "<timestamp>.<body>">
X-Request-ID: <delivery id — dedupe on this, retries reuse it>

{
  "event": "card.complete",
  "task": { "id": "…", "title": "Read chapter 4", "kind": "study" },
  "xpAwarded": 25,
  "nextOccurrence": { "eventAt": "2026-08-15T16:30:00Z" }
}`}
        />
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------ quick start */

/**
 * The brief, in one sentence.
 *
 * This used to be forty lines of shell and rules pasted into a chat window,
 * which meant every change to setup was a change to this page and a change to
 * whatever anyone had already copied. It is a fetch of a file in the repo now,
 * so the instructions travel with the code they describe.
 */
const AGENT_BRIEF = AGENT_ONE_LINER;

const CLONE_STEPS = `git clone ${REPO_URL}.git Life_OS
cd Life_OS
pnpm setup
pnpm dev`;

function QuickStart() {
  return (
    <section id="start" className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="Quick start"
        title="Run it, then hand it to your agent"
        lede="Two steps and you are done. Needs Node 22.5 or newer and pnpm. `pnpm setup` writes your .env, generates your API token, installs everything, provisions the database, applies migrations, and seeds starter habits — it is safe to re-run."
      />

      {/* ------------------------------------------------------- step one */}
      <Reveal className="mt-14">
        <Step n={1} title="Start the server" />
      </Reveal>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <Reveal>
          <CodeBlock code={CLONE_STEPS} label="install and run" />
        </Reveal>

        <Reveal delay={100}>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { k: "App", v: "127.0.0.1:5173" },
              { k: "API", v: "127.0.0.1:8787" },
              { k: "Sign-in", v: "API token" },
              { k: "Database", v: "data/lifeos.db" },
            ].map((r) => (
              <div
                key={r.k}
                className="flex items-center justify-between rounded-xl border border-white/[0.06] px-4 py-2.5"
              >
                <span className="text-sm text-[var(--muted)]">{r.k}</span>
                <span className="font-mono text-xs text-[var(--text)]">
                  {r.v}
                </span>
              </div>
            ))}
          </div>
          <div className="panel mt-3 p-5">
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              Setup generates a strong{" "}
              <code className="font-mono text-xs text-[var(--text)]">API_TOKEN</code>{" "}
              and prints it once. Paste it into the app on first load. That token
              is the only credential Life OS has — there is no account, no
              password, and no shipped default.
            </p>
          </div>
        </Reveal>
      </div>

      {/* ------------------------------------------------------- step two */}
      <Reveal className="mt-16">
        <Step n={2} title="Paste this into your agent" />
      </Reveal>

      <Reveal className="mt-6">
        <p className="mb-5 max-w-3xl text-[var(--muted)]">
          You do not configure Life OS by clicking through settings. You tell an
          agent what you want out of your days, and it writes the habits, the
          schedule, and the scoring for you. Works with Hermes, OpenClaw, Claude
          Code, or anything that can run a shell and call an API.
        </p>
        <CodeBlock
          code={AGENT_BRIEF}
          label="paste into your agent"
          previewLines={12}
        />
      </Reveal>

      {/*
       * The upgrade path, offered beside the install path rather than buried.
       * Someone already running 2.x who pastes the sentence above gets an agent
       * reading the fresh-install document, which is written to send them here
       * — but only after it has had them check. Cheaper to put the right
       * sentence on the page.
       */}
      <Reveal className="mt-6">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
          <h4 className="text-sm font-semibold">
            Already running an older Life OS?
          </h4>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
            Use this sentence instead. 3.0 refuses protocol 3 outright, so the
            moment the server updates, the app on your phone stops working until
            the new APK is on it — the upgrade document exists to get that order
            right. You will not have to pair again, and nothing is wiped.
          </p>
          <div className="mt-4">
            <CodeBlock
              code={AGENT_UPGRADE_ONE_LINER}
              label="upgrading from 2.x"
              previewLines={12}
            />
          </div>
          <a
            href={AGENT_UPGRADE_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block text-xs text-[var(--accent)] hover:underline"
          >
            Read what it says first →
          </a>
        </div>
      </Reveal>

      <Reveal className="mt-10">
        <div className="panel p-6 sm:p-10">
          <AgentFlowDiagram className="mx-auto w-full max-w-2xl" />
        </div>
      </Reveal>

      <div className="mt-12 grid gap-4 md:grid-cols-2">
        {[
          {
            icon: Plug,
            title: "MCP for agents, REST for apps",
            body: "Deliberately two shapes. The REST API is built for a screen — one dashboard payload, polled. The MCP tools are built for an agent — a whole day or a whole range in one call, so it is not reconstructing your week from forty round-trips.",
          },
          {
            icon: Bot,
            title: "Front-page cards, including SVG and controls",
            body: "Two content slots. An agent can draw a card with its own inline SVG (sanitized, rendered sandboxed) and put a slider or a button on it — asking \"how did that feel, 1–10\" without the card disappearing when you answer.",
          },
          {
            icon: Terminal,
            title: "It installs itself",
            body: "One sentence at your agent and it clones the repo, runs it as a service that survives a reboot, connects over MCP, and interviews you before creating anything. It asks before it installs.",
          },
        ].map((f, i) => (
          <Reveal key={f.title} delay={i * 70}>
            <div className="panel flex h-full gap-4 p-5">
              <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
              <div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                  {f.body}
                </p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/** Numbered marker for the two quick-start steps. */
function Step({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] font-mono text-sm font-semibold text-[var(--accent)]">
        {n}
      </span>
      <h3 className="text-2xl font-bold tracking-tight">{title}</h3>
    </div>
  );
}

/* -------------------------------------------------------------- database */

function DatabaseSection() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <SectionHeading
        eyebrow="Your data"
        title="One file. On your machine. Permanent."
        lede="There is nothing to provision and no account to create. The first run creates a SQLite database and it stays there — through restarts, rebuilds, and git pulls."
      />

      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {[
          {
            icon: Database,
            title: "Created automatically",
            body: "pnpm setup builds it, and the API also self-migrates on boot — so a fresh clone works even if you skip the setup step entirely.",
          },
          {
            icon: HardDrive,
            title: "Never overwritten",
            body: "Migrations only add. The seed only fills empty tables. Re-running setup on an existing install cannot delete your history.",
          },
          {
            icon: Github,
            title: "Never committed",
            body: "data/*.db is gitignored, so pushing the repo never pushes your life. Everyone who clones gets their own empty database.",
          },
        ].map((f, i) => (
          <Reveal key={f.title} delay={i * 70}>
            <div className="panel h-full p-5">
              <f.icon className="mb-3 h-5 w-5 text-[var(--accent)]" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                {f.body}
              </p>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal className="mt-8">
        <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-sm text-[var(--muted)]">
            Back it up by copying one file, or export everything as JSON from
            Settings.
          </p>
          <Link to="/docs/database" className="btn py-2 text-sm">
            Database docs <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------- app */

function AppSection() {
  const shots = [
    {
      src: "landing/landing-page.jpeg",
      alt: "Today — the day's habits as cards",
    },
    {
      src: "landing/goals-page.jpeg",
      alt: "Goals with rungs and art",
    },
    {
      src: "landing/analytics.jpeg",
      alt: "Analytics — XP against target",
    },
  ];

  return (
    <section id="app" className="mx-auto max-w-[1400px] px-5 py-24">
      <SectionHeading
        eyebrow="The app"
        title="Android now. iOS is coming."
        lede="Same day, same token, on the phone. Pair by scanning the dashboard QR. The three screens below are the real app — Today, Goals, Analytics."
      />

      <Reveal className="mt-12">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-6">
          {shots.map((s) => (
            <img
              key={s.src}
              src={asset(s.src)}
              alt={s.alt}
              className="w-full rounded-2xl border border-white/[0.08] shadow-[0_20px_40px_rgba(0,0,0,0.45)]"
            />
          ))}
        </div>
      </Reveal>

      <Reveal className="mt-10">
        <div className="panel mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
            <div>
              <h3 className="font-semibold">Install the Android APK</h3>
              <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                Point it at this machine on the same Wi-Fi, or a tunnel. You
                will need to allow installing from unknown sources. iOS follows
                once Apple signing is in place.
              </p>
            </div>
          </div>
          <AndroidDownload className="shrink-0" />
        </div>
      </Reveal>
    </section>
  );
}

/* -------------------------------------------------------------- final CTA */

function FinalCta() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-24 pt-8">
      <Reveal>
        <div className="panel panel-accent relative overflow-hidden px-6 py-16 text-center sm:px-12">
          <img
            src={asset("icon.png?v=3")}
            alt=""
            className="mx-auto mb-7 h-24 w-24 sm:h-28 sm:w-28"
          />
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Stop rebuilding your system.
            <br />
            <span className="text-[var(--accent)]">Let an agent run it.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-[var(--muted)]">
            Clone it, run one command, and point your agent at the skill file.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <PrimaryCta className="px-6 py-3 text-base" />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="btn px-6 py-3 text-base"
            >
              <Github className="h-4 w-4" /> Source
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="relative z-10 border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8">
        <div className="flex items-center gap-2.5">
          <img src={asset("icon.png?v=3")} alt="" className="h-7 w-7" />
          <span className="font-mono text-xs text-[var(--faint)]">
            LIFE OS · let AI agent manage your life
          </span>
        </div>
        <div className="flex flex-wrap gap-5 font-mono text-xs text-[var(--faint)]">
          <Link to="/docs" className="hover:text-[var(--muted)]">
            docs
          </Link>
          <Link to="/docs/skill" className="hover:text-[var(--muted)]">
            agent skill
          </Link>
          <Link to="/docs/api" className="hover:text-[var(--muted)]">
            api
          </Link>
          <Link to="/docs/database" className="hover:text-[var(--muted)]">
            database
          </Link>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-[var(--muted)]">
            github
          </a>
        </div>
      </div>
    </footer>
  );
}
