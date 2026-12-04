# Goals: conditions, ladders, celebrations

Read this before you create a goal, and before you tell a user they finished
one.

## Goals are machine-checkable

A goal is a condition, not a title. Every write in the app re-evaluates every
goal, so a goal fires the moment the thing that completes it is recorded.

```json
{ "type": "property", "key": "books_read", "op": ">=", "value": 20 }
{ "type": "metric", "metric": "tasks_completed", "window": "30d", "op": ">=", "value": 60 }
{ "type": "all", "of": [ … ] }
```

Metrics: `total_xp`, `habit_completions`, `habit_streak`, `study_minutes`,
`tasks_completed`, `days_active`. Windows: `all`, `7d`, `30d`, `90d`, `year`.

`lifeos_query { "entity": "capabilities" }` returns the operators, metrics and
windows this instance actually accepts, so you can check rather than remember.

If a goal cannot be written as a condition, you need a counter for it. Define
one, then push to it when something happens on your side:

```json
lifeos_apply { "ops": [
  { "op": "property.define", "key": "books_read", "label": "Books finished", "kind": "counter" },
  { "op": "property.increment", "key": "books_read", "by": 1 }
] }
```

Nothing in the app needs to be taught what a book is.

**Met is not achieved.** The condition coming true sets `conditionMetAt` and
puts the goal in `pendingCelebrations`. It becomes `achieved` only once the user
has seen the celebration. Do not congratulate someone for something they have
not been shown.

## Rarity: one goal, five heights

A goal is normally one condition: met or not. That is a switch, and a switch
cannot describe "read 12 books" versus "read 50" — those had to be two unrelated
goals with two unrelated celebrations, and nothing said the second was the
harder version of the first.

`tiers` is a ladder on one goal. **Up to 5 rungs, defined bottom first**, each
with its own condition, words, art and celebration.

```json
lifeos_apply { "ops": [{
  "op": "goal.create",
  "title": "Books this year",
  "emoji": "📚",
  "tiers": [
    { "label": "Bronze", "condition": { "type": "property", "key": "books_read", "op": ">=", "value": 12 },
      "theme": "spark",  "description": "One a month. The habit exists." },
    { "label": "Silver", "condition": { "type": "property", "key": "books_read", "op": ">=", "value": 25 },
      "theme": "ember",  "description": "Two a month. It is not an accident any more." },
    { "label": "Gold",   "condition": { "type": "property", "key": "books_read", "op": ">=", "value": 50 },
      "theme": "gold",   "description": "A book a week.",
      "backgroundImageUrl": "https://…/shelf.jpg",
      "iconImageUrl": "https://…/gold-spine.png" },
    { "label": "Mythic", "condition": { "type": "property", "key": "books_read", "op": ">=", "value": 100 },
      "theme": "void",   "description": "A hundred. Nobody does this." }
  ]
}] }
```

**The rules, and why they are what they are.**

- **Array order is the ladder.** `rank` is optional; the order you write them in
  is the order they are reached, and the ranks stored are always `1..n`.
- **A higher rung implies every lower one.** Clear rung 3 and rungs 1 and 2 are
  marked too, because "50 books" cannot be true while "12 books" is false.
  Write your rungs as increasing bars, not as unrelated tests — a ladder whose
  rungs can be true in any order is not a ladder, and this rule will surprise
  you.
- **One celebration per rung, lowest first.** A user who crosses three rungs in
  one write sees three celebrations, in order. That is the point.
- **The goal finishes at the top rung.** `status: "achieved"` and
  `goal.achieved` fire when the last rung is witnessed; every rung below fires
  `goal.tier` instead, so you can react to "they hit Gold" without treating it
  as the end.
- **Sending `tiers` replaces the whole ladder.** Rungs are defined relative to
  each other, so a partial update is how Gold ends up below Bronze. A rung that
  keeps its **rank and label** keeps the date the user earned it and does not
  replay its celebration — so rewording is safe, renaming is not.
- **`[]` removes the ladder.** The goal goes back to being ordinary.
- **Five is the limit and it is the point.** More rungs is a progress bar with
  extra steps, and the value of the top rung is that reaching it is rare.

## Themes

`theme` picks the *feeling* of the celebration — the halo, the confetti, how
loud it is. You choose from a closed set; you do not choose hex codes, because
you do not know what accent the user is running and a rung hard-coding purple
against a gold theme reads as a bug rather than as a rarity.

| theme | reads as | loudness |
|---|---|---|
| `spark` | quiet, cool, a first step | ▁ |
| `ember` | warm, forged, effort | ▃ |
| `frost` | sharp, crystalline | ▄ |
| `gold` | the obvious achievement | ▆ |
| `aurora` | rare, many-coloured | ▇ |
| `void` | the top of a ladder nobody climbs | █ |

Give the top rung the loudest one. A ladder where every rung celebrates
identically has rarities in the data and none on the screen.

The user's own celebration setting still wins: a theme's loudness multiplies it
rather than replacing it, so someone who set celebrations to minimal keeps
minimal.

## Tier art

A tier's own `iconImage*` / `backgroundImage*` — same dimensions as everything
else, see [`art.md`](art.md) — replaces the goal's once that rung is reached.
The card *becomes* the tier: its colour, its name, its picture. And the
background is the one place the art gets the stage it was made for, full-screen
behind the celebration.

Art on the top rung or two is usually the right amount. A picture on every rung
of every goal is wallpaper.

## Re-checking by hand

Writes re-evaluate goals for you. `lifeos_apply { "ops": [{ "op":
"goal.evaluate" }] }` forces a pass when the thing that moved happened outside
Life OS entirely.

Being told the moment a rung is crossed, instead of asking: [`webhooks.md`](webhooks.md).
