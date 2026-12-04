# Cards: the front page is yours

Read this when you are putting something on the user's front page, or when a
card you set is not drawing the way you expected.

Two slots, and **you decide entirely what goes in them.** This is the one
surface in Life OS with no fixed shape — everything else is a row in a list.
Use it. A card that is a wall of grey text next to a card with a book cover on
it is a worse app than two cards that look like what they are about.

A card is a task with `slot: 0` or `slot: 1`. There is no separate card object,
which is why everything below is a field on `task.create` or `task.update`.

| Field | What it does |
|---|---|
| `title` · `subtitle` · `body` | The words. `body` keeps your line breaks. |
| `emoji` | The tile beside the title, when no icon image is set. |
| `themeColor` | Tints the border, the tile and the default wash. |
| `imageUrl` **or** `imageData` | **The picture** — what the card is about. `cardStyle.layout` decides where it goes. `imageData` is a `data:` URI, so it needs no network and survives offline. |
| `iconImageUrl` **or** `iconImageData` | **The icon** — the small tile beside the title, in place of the emoji. A *separate* slot, so one card can have a photograph behind its text **and** its own icon. Drawn at about 50pt square; keep it small. |
| `svg` | Inline SVG, sanitised server-side. Draw your own diagram. Web only — the phone skips it, so pair it with an image if the card matters there. |
| `progress` | 0–100. Draws a bar. |
| `ctaLabel` + `ctaLink` | A link out. |
| `control` | **One** interactive widget — a slider to ask something, or a button. Fires `card.interaction` if you subscribed. |
| `cardStyle` | Layout and paint. Below. |
| `habitId` | The habit this card is about. |
| `linkedTaskId` | The scheduled block this card is about. |
| `resources` | `[{label, url, kind}]`. |
| `xpOnComplete` | Reward for finishing it. |

## `cardStyle` — the arrangement

Every field optional. Omit it and the card looks as cards always have.

```json
{
  "layout": "background",   // banner | background | side | plain
  "overlay": 0.7,           // 0.35–0.92, scrim over a background image
  "gradient": { "from": "#1E1B4B", "to": "#0B1020" },
  "border": "accent",       // accent | hairline | none
  "align": "left"           // left | center
}
```

- **`banner`** — the picture across the top. The default, right for something wide.
- **`background`** — behind the text, under a scrim. For atmosphere. The scrim
  is floored at 0.35 and you cannot turn it off: a card whose body cannot be
  read is not a style choice.
- **`side`** — a small square beside the title. A book cover, an album, a face —
  anything a banner crop would cut in half.
- **`plain`** — no picture even if one is set. Turn it off without deleting it.

`layout` only ever moves **the picture**. The icon is its own slot and is drawn
in the tile whatever the layout says, so `background` + `iconImageData` is a
wash behind your text with your own icon on top — the combination that used to
be impossible, because one image field had to be either the atmosphere or the
icon and could not be both.

A book you are tracking:

```json
lifeos_apply { "ops": [{
  "op": "task.create",
  "title": "A Game of Thrones", "subtitle": "p.550 / ~800",
  "slot": 0, "progress": 69, "habitId": "<the reading habit>",
  "imageUrl": "https://…/cover.jpg",
  "cardStyle": { "layout": "side", "border": "hairline" },
  "body": "Next rung p.600. Companion book — progress is enough, no takes required."
}] }
```

Tonight's session, explained:

```json
lifeos_apply { "ops": [{
  "op": "task.create",
  "title": "Why tonight is Ch 5", "slot": 1,
  "linkedTaskId": "<the 19:00 study block>",
  "imageData": "data:image/png;base64,…",
  "iconImageData": "data:image/png;base64,…",
  "cardStyle": { "layout": "background", "overlay": 0.72, "align": "center" },
  "control": { "kind": "slider", "label": "How hard did that feel?", "min": 1, "max": 5 }
}] }
```

## Linking, and what it does not do

`habitId` and `linkedTaskId` are **pointers**. The card shows what it is about,
so the user is not matching two similar titles by eye. Neither completes the
other: a card explaining tonight's study block is not that block, and wiring
them together would recreate exactly the duplication the agenda model removed.

If you want the *thing itself* on the timeline, that is a habit with a
`scheduledTime` or a task with an `eventAt`. The card is commentary.

## A pinned card is not also a row

Pinning is a statement about **where** a task is shown. A task with `slot: 0` or
`slot: 1` is drawn as a card and is deliberately left out of the day's list, the
timeline and the agenda — it is already on the screen, in a richer form, with
its own Complete button.

So you do not need a companion task for a card, and you should not make one:
that is the same duplication as a habit plus a matching task, and it gives the
user two things to tick for one act. Unpin a card (`slot: null` on
`task.update`) and it becomes an ordinary row again.

## Restraint

Two slots is the limit and it is the point. A third thing means deciding which
of the two matters less. Prefer one card that is worth reading over two that are
not, and drop the picture entirely when it is decoration — a plain card is a
perfectly good card.

Pictures — the exact dimensions, the crop, the scrim — are in
[`art.md`](art.md).
