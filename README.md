# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tian-0327/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tian-0327/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** is a complete, offline browser app where autonomous bot strategies compete in
replayable sealed-bid delivery duels. Watch a duel live, replay a loss order by order, run a
round-robin leaderboard, and compare two versions of your bot on identical tasks.

## Open the app

Open `game/index.html` in desktop Chrome. That is all: static files, no build step, no network
requests (a Content-Security-Policy in the page forbids connections).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units** and pays at most
  **8–28 points** (the price ceiling).
- Each bot starts with **24 capacity units**. Cost is **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own remaining capacity, then
  submit one hidden integer bid or pass.
- A bid is valid only if it is **above cost**, **at or below the ceiling**, and the bot has
  **enough capacity**. The **lowest valid bid wins**; equal bids go to fixed **seat 1 priority**.
- The winner spends the capacity and earns **bid − cost**.
- The same order sequence is played **twice with the seats swapped**. Higher total score wins the
  duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward and back
   through all 60 orders with both bids, the winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every order, with a plain
   explanation of why each order was won or lost. Seed and duel-log hash are always shown.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders via the
   two-leg duel), with wins/draws/losses, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run version X and version Y against the same three opponents on the
   same seeds; see the score/league difference and every order where the result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import of a full duel log
   (imports are hash-verified, so edited logs are rejected).

## Built-in bots

All deterministic; the same seed and bots always produce the identical duel log.

- **Sprint** — bids low to win volume.
- **Sprint v2** — Sprint, but skips thin-margin big orders to save capacity.
- **Marge** — bids for margin, or passes.
- **Taktik** — adapts to remaining capacity and orders left.
- **Taktik v2** — Taktik with profit-density awareness.
- **Zufall-fix** — seeded pseudo-random bids.

## Bot interface

A bot is a JavaScript object with a `bid(state)` function returning an integer bid or `null`
(pass). It never sees the opponent's hidden bid or capacity.

```js
const myBot = {
  id: "my-bot",
  name: "My Bot",
  version: "1.0",
  blurb: "What it does, in one line.",
  bid(state) {
    // state: { seed, leg, seat,
    //   order: { index, size, ceiling, cost },
    //   ownCapacity, ownScore, ordersLeft,
    //   history, random() }
    if (state.ownCapacity < state.order.size) return null;
    const margin = state.order.ceiling - state.order.cost;
    if (margin < 3) return null;
    return state.order.cost + Math.ceil(margin / 3);
  },
};
```

### Add a bot

1. Add the object to the `BOTS` array in `game/engine.js`.
2. Keep it deterministic: use `state.random()`, never `Math.random()` or the clock.
3. Reload `game/index.html` — the bot appears in every selector, the leaderboard and comparisons.

## Repository layout

- `game/` — the app (`index.html` at its root, plus `styles.css`, `engine.js`, `app.js`).
- `screenshots/` — live duel, replay, leaderboard and version comparison captures.
- `main.ts` — Node 22 entrypoint; writes `game/`, `screenshots/` and `dossier.json` to `/output`
  (set `MAKEFUN_OUTPUT_DIR` for a local dry run).
- `tests/engine.test.mjs` — engine tests: `node tests/engine.test.mjs`.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
