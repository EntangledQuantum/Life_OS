# Art: pictures, dimensions, and how the day is drawn

Read this before you attach a picture to anything, and before you change the
shape the day is drawn in.

## Pictures: habits, goals, tiers

Habits and goals take the same two picture slots a card takes, with the same
meanings. Every one of them is optional, and **most things should have none** —
a picture earns its place when it says something the emoji cannot.

| Field | What it is |
|---|---|
| `iconImageUrl` / `iconImageData` | **The icon.** The small square, in place of the emoji. |
| `backgroundImageUrl` / `backgroundImageData` | **The background.** Fills the card behind the text, under a scrim. |
| `artOverlay` | How dark that scrim is, `0.35`–`0.92`. |

`…Data` is a `data:` URI and wins over `…Url` when both are set. Inline art
needs no network and survives the phone being offline, which is the case this
app is built for; a URL is better for anything large, because every inline byte
rides on every dashboard poll.

## The dimensions, exactly

A habit card and a goal card are deliberately **the same shape**, so one picture
works in either place and there is one set of numbers to remember.

**Background — 3:2 landscape. 1200 × 800 recommended, 600 × 400 minimum.**

It is drawn `cover`: scaled to fill the box and cropped equally from both sides
of whichever dimension is too long. So the subject belongs in the **middle** —
anything near an edge is the first thing to go. 3:2 is what the box is on both
clients; hand us 16:9 and the sides get cut, hand us a square and the top and
bottom do. More pixels than the box because a phone draws it at 3× density; not
many more, because this is JSON on a wire.

**Icon — square. 256 × 256 recommended, 96 × 96 minimum.**

Drawn at about **44pt** — roughly a thumbnail. Anything with fine detail, thin
lines or small text reads as mud at that size. One shape, one subject, high
contrast. 256 is 44pt at 3× with room to spare.

**Where each one shows up**

| | icon | background |
|---|---|---|
| Habit card (dashboard) | in place of the emoji | behind the card |
| Habit row (phone, day list) | in place of the emoji | not shown — a row is not a card |
| Goal card | in place of the emoji | behind the card |
| Celebration | the medallion | full-screen behind everything |

Both clients cache what they fetch — the dashboard in Cache Storage, the phone
on disk via `expo-image` — so a picture is pulled once and then survives
reloads, restarts and flight mode. You do not need to re-send it, and you should
not: setting the same art repeatedly is churn on every device that is watching.

## The scrim is not optional

`artOverlay` is clamped to `0.35`–`0.92` and cannot be turned off. A habit whose
name cannot be read over its own photograph is a broken row, not a style choice.
If your picture is busy or bright, raise it rather than fighting it.

## How the day is drawn

The dashboard and the phone draw the day as one picture, chosen by the user in
Settings. You can set it:

```json
lifeos_apply { "ops": [{ "op": "xp.update_rules", "growthStyle": "bloom" }] }
```

…but **ask first**: it is the thing they look at every day and the choice is
theirs, not an optimisation for you to make.

| style | what it shows |
|---|---|
| `bloom` | a petal per habit — the default |
| `constellation` | a star per habit, joined into a figure as the day closes |
| `ascent` | a trail up a ridge; the sky is the clock, the marker is the score |
| `sprout` | a plant that grows toward today's target |
| `orb` | fills with light toward today's target |

The first three show *which habits* did it, so they need habits to be worth
looking at. `sprout` and `orb` show today against target and nothing else, which
is simpler on purpose.

`lifeos_query { "entity": "xp_model" }` returns this instance's live numbers —
the target, the current style, every habit's share of the pool.

Tier art, and which theme a celebration uses, are in [`goals.md`](goals.md).
Card pictures are in [`cards.md`](cards.md).
