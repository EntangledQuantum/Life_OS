# Webhooks: be told, don't poll

Read this when you want Life OS to wake you instead of asking it every few
minutes what happened.

## Subscribe per item, not globally

Set `webhookOnComplete: true` on the things that matter. A daily water habit
does not need to wake you up; the chapter they have been stuck on for a week
might.

If a task carries a slider, `webhookOnInteract` tells you the answer without the
card disappearing.

## Register a target

```json
lifeos_apply { "ops": [{
  "op": "webhook.create",
  "preset": "hermes",
  "url": "https://your-agent.example/hooks/lifeos"
}] }
```

`preset` is `hermes`, `openclaw` or `generic`. Hermes gets an HMAC over
`<timestamp>.<body>`; OpenClaw gets a bearer token. The secret is generated
server-side and shown **once**, on the call that creates it — store it then or
rotate it later, because there is no endpoint that will read it back to you.

`url` must be `http` or `https`. Anything else is refused, on create and on
update alike, so a target cannot be edited into something undeliverable.

Check it reaches you before you rely on it:

```json
lifeos_apply { "ops": [{ "op": "webhook.test", "id": "<target id>" }] }
```

`lifeos_query { "entity": "webhook_deliveries" }` is the record of what was
sent and what came back — the first thing to read when you believe you should
have been called and were not.

## Receiving

Deliveries carry `X-Request-ID` and are retried three times. **Dedupe on that
id**, because a retry reuses it. A handler that is not idempotent will double
every counter it keeps.

## Goal events have two shapes

A tiered goal fires `goal.tier` on every rung the user witnesses — with
`tierLabel`, `tierRank` and `isTopTier` — and `goal.achieved` only on the last
one. Congratulating someone for finishing a goal they are three rungs into is
worse than saying nothing.

The full event list and payload shapes are in
[`docs/API.md`](../../../API.md). Ladders are in [`goals.md`](goals.md).
