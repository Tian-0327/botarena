import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const E = require("../game/engine.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok -", name);
}

check("orders: exactly 30, size 1-5, ceiling 8-28, cost 3/unit", () => {
  for (const seed of ["a", "arena-42", "league-7-1", "12345"]) {
    const orders = E.generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5, JSON.stringify(o));
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28, JSON.stringify(o));
      assert.equal(o.cost, o.size * 3);
    }
  }
});

check("order generation is deterministic per seed", () => {
  assert.deepEqual(E.generateOrders("arena-42"), E.generateOrders("arena-42"));
  assert.notDeepEqual(E.generateOrders("arena-42"), E.generateOrders("arena-43"));
});

check("bid validity boundaries: above cost, at ceiling, capacity, integer, pass", () => {
  const order = { index: 1, size: 2, ceiling: 20, cost: 6 };
  assert.equal(E.validateBid(6, order, 24).valid, false);   // equal to cost: invalid
  assert.equal(E.validateBid(7, order, 24).valid, true);    // cost + 1: valid
  assert.equal(E.validateBid(20, order, 24).valid, true);   // at ceiling: valid
  assert.equal(E.validateBid(21, order, 24).valid, false);  // above ceiling
  assert.equal(E.validateBid(10, order, 1).valid, false);   // capacity 1 < size 2
  assert.equal(E.validateBid(10, order, 2).valid, true);    // capacity exactly enough
  assert.equal(E.validateBid(10.5, order, 24).valid, false);
  assert.equal(E.validateBid(null, order, 24).valid, false);
});

check("lowest valid bid wins; equal bids go to fixed seat 1", () => {
  const order = { index: 1, size: 2, ceiling: 20, cost: 6 };
  assert.equal(E.resolveOrder(order, [12, 9], [24, 24]).winnerSeat, 1);
  assert.equal(E.resolveOrder(order, [9, 12], [24, 24]).winnerSeat, 0);
  assert.equal(E.resolveOrder(order, [10, 10], [24, 24]).winnerSeat, 0);
  assert.equal(E.resolveOrder(order, [null, 10], [24, 24]).winnerSeat, 1);
  assert.equal(E.resolveOrder(order, [null, null], [24, 24]).winnerSeat, null);
  assert.equal(E.resolveOrder(order, [6, 20], [24, 24]).winnerSeat, 1); // invalid low bid loses
});

check("duel: two legs, same orders, seats swapped, capacity and score accounting", () => {
  const log = E.runDuel("taktik", "sprint", "arena-42");
  assert.equal(log.legs.length, 2);
  assert.deepEqual(log.legs[0].seats, ["taktik", "sprint"]);
  assert.deepEqual(log.legs[1].seats, ["sprint", "taktik"]);
  for (const leg of log.legs) {
    assert.equal(leg.events.length, 30);
    const spent = { taktik: 0, sprint: 0 };
    const earned = { taktik: 0, sprint: 0 };
    for (const e of leg.events) {
      assert.equal(e.size, log.orders[e.order - 1].size);
      assert.equal(e.ceiling, log.orders[e.order - 1].ceiling);
      if (e.winner) {
        spent[e.winner] += e.size;
        earned[e.winner] += e.bids[e.winner] - e.cost;
        assert.equal(e.profit, e.bids[e.winner] - e.cost);
        assert.ok(e.bids[e.winner] > e.cost && e.bids[e.winner] <= e.ceiling);
      }
      for (const id of ["taktik", "sprint"]) assert.ok(e.capacityAfter[id] >= 0);
    }
    for (const id of ["taktik", "sprint"]) {
      assert.equal(leg.capacityLeft[id], 24 - spent[id]);
      assert.equal(leg.score[id], earned[id]);
    }
  }
  assert.equal(log.totals.taktik, log.legs[0].score.taktik + log.legs[1].score.taktik);
  assert.equal(log.totals.sprint, log.legs[0].score.sprint + log.legs[1].score.sprint);
  const expectedWinner = log.totals.taktik === log.totals.sprint ? null
    : log.totals.taktik > log.totals.sprint ? "taktik" : "sprint";
  assert.equal(log.winner, expectedWinner);
});

check("determinism: same seed and bots give byte-identical log and hash", () => {
  const a = E.runDuel("zufall-fix", "marge", "seed-x");
  const b = E.runDuel("zufall-fix", "marge", "seed-x");
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{16}$/);
  assert.notEqual(E.runDuel("zufall-fix", "marge", "seed-y").hash, a.hash);
});

check("all built-in bots are deterministic and bid legally", () => {
  assert.ok(E.BOTS.length >= 4);
  for (const bot of E.BOTS) {
    const log = E.runDuel(bot.id, "taktik", "legal-1");
    for (const leg of log.legs) for (const e of leg.events) {
      const bid = e.bids[bot.id];
      if (bid !== null) assert.ok(Number.isInteger(bid) && bid > e.cost && bid <= e.ceiling, bot.id + " " + bid);
    }
  }
});

check("JSON export/import round-trip and tamper rejection", () => {
  const log = E.runDuel("marge", "zufall-fix", "json-9");
  const parsed = E.parseDuelLog(JSON.stringify(log));
  assert.equal(parsed.hash, log.hash);
  assert.deepEqual(parsed.totals, log.totals);
  const tampered = JSON.parse(JSON.stringify(log));
  tampered.totals.marge += 1;
  assert.throws(() => E.parseDuelLog(JSON.stringify(tampered)), /hash mismatch/);
  assert.throws(() => E.parseDuelLog("{}"), /botarena-duel/);
});

check("leaderboard: round-robin, 3/1/0 league points, average score", () => {
  const r = E.runLeaderboard("league-7", 3);
  assert.equal(r.rows.length, E.BOTS.length);
  const pairs = (E.BOTS.length * (E.BOTS.length - 1)) / 2;
  assert.equal(r.matches.length, pairs * 3);
  for (const row of r.rows) {
    assert.equal(row.played, (E.BOTS.length - 1) * 3);
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.leaguePoints, row.wins * 3 + row.draws);
    assert.ok(Math.abs(row.averageScore - row.totalScore / row.played) < 0.06);
  }
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].leaguePoints >= r.rows[i].leaguePoints);
  assert.deepEqual(E.runLeaderboard("league-7", 3).rows, r.rows);
});

check("version comparison: same opponents and seeds, changed orders listed", () => {
  const r = E.compareVersions("sprint", "sprint-v2", ["marge", "taktik", "zufall-fix"], "cmp-3", 5);
  assert.equal(r.series.length, 15);
  assert.equal(r.summary.xScore, r.series.reduce((s, row) => s + row.xScore, 0));
  assert.equal(r.summary.yScore, r.series.reduce((s, row) => s + row.yScore, 0));
  assert.equal(r.summary.scoreDiff, r.summary.yScore - r.summary.xScore);
  assert.equal(r.summary.changedOrderCount, r.changedOrders.length);
  assert.ok(r.changedOrders.length > 0);
  for (const c of r.changedOrders) assert.ok(c.order >= 1 && c.order <= 30 && (c.leg === 1 || c.leg === 2));
  // Identical orders guarantee: replaying X's duel on a series seed reproduces its score.
  const first = r.series[0];
  assert.equal(E.runDuel("sprint", first.opponent, first.seed).totals.sprint, first.xScore);
});

console.log(`\n${passed} engine tests passed.`);
