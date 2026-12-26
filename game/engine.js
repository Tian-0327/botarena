"use strict";
/*
 * BotArena engine — deterministic sealed-bid delivery duels.
 * Classic script for file:// use in Chrome; also loadable from Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BotArena = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const ORDER_COUNT = 30;
  const START_CAPACITY = 24;
  const COST_PER_UNIT = 3;

  function hashString(str) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0) * 4294967296 + (h1 >>> 0);
  }

  function mulberry32(seedNumber) {
    let a = seedNumber >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFor(parts) {
    return mulberry32(hashString(parts.join("|")) % 4294967296);
  }

  function generateOrders(seed) {
    const rng = rngFor(["botarena-orders", String(seed)]);
    const orders = [];
    for (let i = 0; i < ORDER_COUNT; i++) {
      const size = 1 + Math.floor(rng() * 5); // 1..5
      const cost = size * COST_PER_UNIT;
      let ceiling;
      if (rng() < 0.22) {
        // Tight order: only a thin margin above cost.
        ceiling = Math.min(28, Math.max(8, cost + 1 + Math.floor(rng() * 4)));
      } else {
        const low = Math.max(8, cost + 2);
        ceiling = low + Math.floor(rng() * (29 - low)); // low..28
      }
      ceiling = Math.max(8, Math.min(28, ceiling));
      orders.push({ index: i + 1, size, ceiling, cost });
    }
    return orders;
  }

  function validateBid(bid, order, capacity) {
    if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
    if (!Number.isInteger(bid)) return { valid: false, reason: "bid is not an integer" };
    if (capacity < order.size) return { valid: false, reason: "not enough capacity" };
    if (bid <= order.cost) return { valid: false, reason: "bid must be above cost " + order.cost };
    if (bid > order.ceiling) return { valid: false, reason: "bid above ceiling " + order.ceiling };
    return { valid: true, reason: "valid" };
  }

  function clampBid(bid, order, capacity) {
    if (capacity < order.size) return null;
    const b = Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(bid)));
    return b > order.cost && b <= order.ceiling ? b : null;
  }

  /*
   * Bot interface: bid(state) -> integer bid or null (pass).
   * state = { seed, leg, seat, order:{index,size,ceiling,cost}, ownCapacity,
   *           ownScore, ordersLeft, history:[past public events], random() }
   * Bots only see their own capacity, never the opponent's hidden bid.
   */
  const BOTS = [
    {
      id: "sprint", name: "Sprint", version: "1.0",
      blurb: "Bids low to win volume; happy with a thin profit on almost every order.",
      bid(s) {
        const extra = s.order.size >= 4 ? 2 : 1;
        return clampBid(s.order.cost + extra, s.order, s.ownCapacity);
      },
    },
    {
      id: "sprint-v2", name: "Sprint v2", version: "2.0",
      blurb: "Sprint, but skips thin-margin big orders to save capacity for better ones.",
      bid(s) {
        const margin = s.order.ceiling - s.order.cost;
        if (s.order.size >= 4 && margin <= 3 && s.ordersLeft > 6) return null;
        const extra = margin >= 10 ? 3 : s.order.size >= 4 ? 2 : 1;
        return clampBid(s.order.cost + extra, s.order, s.ownCapacity);
      },
    },
    {
      id: "marge", name: "Marge", version: "1.0",
      blurb: "Bids for margin: asks for most of the available profit or passes.",
      bid(s) {
        const margin = s.order.ceiling - s.order.cost;
        if (margin < 4) return null;
        const wanted = Math.max(4, Math.round(margin * 0.7));
        return clampBid(s.order.cost + wanted, s.order, s.ownCapacity);
      },
    },
    {
      id: "taktik", name: "Taktik", version: "1.0",
      blurb: "Adapts to remaining capacity and orders left; spends late, guards early.",
      bid(s) {
        const margin = s.order.ceiling - s.order.cost;
        if (margin < 2) return null;
        const scarcity = s.ownCapacity / Math.max(1, s.ordersLeft); // capacity per remaining order
        let share;
        if (s.ordersLeft <= 5) share = 0.15;          // endgame: just win it
        else if (scarcity < 0.55) share = 0.62;        // capacity-poor: demand margin
        else if (scarcity < 0.9) share = 0.42;
        else share = 0.25;                             // capacity-rich: compete
        if (scarcity < 0.4 && margin < 6 && s.ordersLeft > 5) return null;
        return clampBid(s.order.cost + Math.max(1, Math.round(margin * share)), s.order, s.ownCapacity);
      },
    },
    {
      id: "taktik-v2", name: "Taktik v2", version: "2.0",
      blurb: "Taktik with profit-density awareness: prefers small orders with fat margins.",
      bid(s) {
        const margin = s.order.ceiling - s.order.cost;
        if (margin < 2) return null;
        const density = margin / s.order.size;
        const scarcity = s.ownCapacity / Math.max(1, s.ordersLeft);
        if (density < 1.2 && s.ordersLeft > 8 && scarcity < 0.8) return null;
        let share = s.ordersLeft <= 5 ? 0.12 : scarcity < 0.55 ? 0.55 : scarcity < 0.9 ? 0.36 : 0.2;
        if (density >= 3) share = Math.max(0.1, share - 0.12); // fight harder for juicy orders
        return clampBid(s.order.cost + Math.max(1, Math.round(margin * share)), s.order, s.ownCapacity);
      },
    },
    {
      id: "zufall-fix", name: "Zufall-fix", version: "1.0",
      blurb: "Seeded pseudo-random bids; identical seed, identical behaviour.",
      bid(s) {
        const r = s.random();
        if (r < 0.15) return null;
        const margin = s.order.ceiling - s.order.cost;
        if (margin < 1) return null;
        const profit = 1 + Math.floor(s.random() * margin);
        return clampBid(s.order.cost + profit, s.order, s.ownCapacity);
      },
    },
  ];

  const botById = {};
  for (const b of BOTS) botById[b.id] = b;

  function resolveOrder(order, seatBids, capacities) {
    // seatBids/capacities are [seat0, seat1]; seat 0 wins ties (fixed seat priority).
    const checks = seatBids.map((bid, seat) => validateBid(bid, order, capacities[seat]));
    let winnerSeat = null;
    for (let seat = 0; seat < 2; seat++) {
      if (!checks[seat].valid) continue;
      if (winnerSeat === null || seatBids[seat] < seatBids[winnerSeat]) winnerSeat = seat;
    }
    let reason;
    if (winnerSeat === null) reason = "No valid bid: both bots passed or bid invalidly, so the order went unfilled.";
    else {
      const other = 1 - winnerSeat;
      if (!checks[other].valid) reason = "Only seat " + (winnerSeat + 1) + " bid validly (" + checks[other].reason + " from the other seat), so it took the order.";
      else if (seatBids[0] === seatBids[1]) reason = "Equal valid bids at " + seatBids[0] + "; fixed seat priority gives the order to seat 1.";
      else reason = "Lowest valid bid wins: " + seatBids[winnerSeat] + " beats " + seatBids[other] + ".";
    }
    return { winnerSeat, checks, reason };
  }

  function playLeg(seed, orders, seatBotIds, legNumber) {
    const capacities = [START_CAPACITY, START_CAPACITY];
    const scores = [0, 0];
    const events = [];
    for (const order of orders) {
      const bids = seatBotIds.map((botId, seat) => {
        const bot = botById[botId];
        const rng = rngFor(["botarena-bot", String(seed), botId, "leg" + legNumber, "order" + order.index]);
        const state = {
          seed: String(seed), leg: legNumber, seat,
          order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
          ownCapacity: capacities[seat], ownScore: scores[seat],
          ordersLeft: ORDER_COUNT - order.index + 1,
          history: events.map((e) => ({ order: e.order, bids: e.bids, winner: e.winner })),
          random: rng,
        };
        const raw = bot.bid(state);
        return raw === undefined ? null : raw;
      });
      const { winnerSeat, checks, reason } = resolveOrder(order, bids, capacities);
      let profit = 0;
      if (winnerSeat !== null) {
        profit = bids[winnerSeat] - order.cost;
        capacities[winnerSeat] -= order.size;
        scores[winnerSeat] += profit;
      }
      events.push({
        leg: legNumber,
        order: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
        seats: seatBotIds.slice(),
        bids: { [seatBotIds[0]]: bids[0], [seatBotIds[1]]: bids[1] },
        seatBids: bids.slice(),
        valid: { [seatBotIds[0]]: checks[0].valid, [seatBotIds[1]]: checks[1].valid },
        winner: winnerSeat === null ? null : seatBotIds[winnerSeat],
        winnerSeat, profit, reason,
        capacityAfter: { [seatBotIds[0]]: capacities[0], [seatBotIds[1]]: capacities[1] },
        scoreAfter: { [seatBotIds[0]]: scores[0], [seatBotIds[1]]: scores[1] },
      });
    }
    return {
      leg: legNumber, seats: seatBotIds.slice(), events,
      score: { [seatBotIds[0]]: scores[0], [seatBotIds[1]]: scores[1] },
      capacityLeft: { [seatBotIds[0]]: capacities[0], [seatBotIds[1]]: capacities[1] },
    };
  }

  function canonical(value) {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
    }
    return JSON.stringify(value);
  }

  function logHash(log) {
    const copy = Object.assign({}, log);
    delete copy.hash;
    const text = canonical(copy);
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = (1n << 64n) - 1n;
    for (let i = 0; i < text.length; i++) {
      h ^= BigInt(text.charCodeAt(i));
      h = (h * prime) & mask;
    }
    return h.toString(16).padStart(16, "0");
  }

  function runDuel(botAId, botBId, seed) {
    if (!botById[botAId] || !botById[botBId]) throw new Error("Unknown bot id.");
    const orders = generateOrders(seed);
    const leg1 = playLeg(seed, orders, [botAId, botBId], 1);
    const leg2 = playLeg(seed, orders, [botBId, botAId], 2); // same orders, seats swapped
    const totals = {
      [botAId]: leg1.score[botAId] + leg2.score[botAId],
      [botBId]: leg1.score[botBId] + leg2.score[botBId],
    };
    const winner = totals[botAId] === totals[botBId] ? null
      : totals[botAId] > totals[botBId] ? botAId : botBId;
    const log = {
      format: "botarena-duel/1",
      seed: String(seed),
      bots: { A: botAId, B: botBId },
      rules: { orders: ORDER_COUNT, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tieBreak: "seat 1 priority" },
      orders, legs: [leg1, leg2], totals, winner,
      result: winner === null ? "draw" : winner === botAId ? "A" : "B",
    };
    log.hash = logHash(log);
    return log;
  }

  function parseDuelLog(text) {
    const log = typeof text === "string" ? JSON.parse(text) : text;
    if (!log || log.format !== "botarena-duel/1") throw new Error("Not a botarena-duel/1 log.");
    if (!Array.isArray(log.orders) || log.orders.length !== ORDER_COUNT) throw new Error("Log must hold exactly 30 orders.");
    if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("Log must hold two legs.");
    for (const leg of log.legs) {
      if (!Array.isArray(leg.events) || leg.events.length !== ORDER_COUNT) throw new Error("Each leg must hold 30 events.");
    }
    const expected = logHash(log);
    if (log.hash && log.hash !== expected) throw new Error("Duel log hash mismatch: file was changed after export.");
    log.hash = expected;
    return log;
  }

  function runLeaderboard(seedBase, seedsPerPair) {
    const n = seedsPerPair || 3;
    const table = {};
    for (const b of BOTS) table[b.id] = { bot: b.id, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, totalScore: 0 };
    const matches = [];
    for (let i = 0; i < BOTS.length; i++) {
      for (let j = i + 1; j < BOTS.length; j++) {
        for (let k = 0; k < n; k++) {
          const seed = String(seedBase) + "-" + (k + 1);
          const log = runDuel(BOTS[i].id, BOTS[j].id, seed); // duel itself plays both seat orders
          matches.push({ a: BOTS[i].id, b: BOTS[j].id, seed, totals: log.totals, winner: log.winner, hash: log.hash });
          for (const id of [BOTS[i].id, BOTS[j].id]) {
            table[id].played++;
            table[id].totalScore += log.totals[id];
          }
          if (log.winner === null) {
            for (const id of [BOTS[i].id, BOTS[j].id]) { table[id].draws++; table[id].leaguePoints += 1; }
          } else {
            const loser = log.winner === BOTS[i].id ? BOTS[j].id : BOTS[i].id;
            table[log.winner].wins++; table[log.winner].leaguePoints += 3;
            table[loser].losses++;
          }
        }
      }
    }
    const rows = Object.values(table).map((r) => Object.assign({}, r, {
      averageScore: r.played ? Math.round((r.totalScore / r.played) * 10) / 10 : 0,
    })).sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore || x.bot.localeCompare(y.bot));
    return { seedBase: String(seedBase), seedsPerPair: n, rows, matches };
  }

  function compareVersions(xId, yId, opponentIds, seedBase, seedCount) {
    const count = seedCount || 5;
    const series = [];
    const changedOrders = [];
    let xLeague = 0, yLeague = 0, xScore = 0, yScore = 0;
    for (const opp of opponentIds) {
      for (let k = 0; k < count; k++) {
        const seed = String(seedBase) + "-" + (k + 1);
        const logX = runDuel(xId, opp, seed);
        const logY = runDuel(yId, opp, seed); // identical orders and seats
        const outcome = (log, focal) => log.winner === null ? "draw" : log.winner === focal ? "win" : "loss";
        const row = {
          opponent: opp, seed,
          xScore: logX.totals[xId], oppScoreVsX: logX.totals[opp], xOutcome: outcome(logX, xId),
          yScore: logY.totals[yId], oppScoreVsY: logY.totals[opp], yOutcome: outcome(logY, yId),
          scoreDiff: logY.totals[yId] - logX.totals[xId],
        };
        series.push(row);
        xScore += row.xScore; yScore += row.yScore;
        xLeague += row.xOutcome === "win" ? 3 : row.xOutcome === "draw" ? 1 : 0;
        yLeague += row.yOutcome === "win" ? 3 : row.yOutcome === "draw" ? 1 : 0;
        for (let leg = 0; leg < 2; leg++) {
          for (let o = 0; o < ORDER_COUNT; o++) {
            const ex = logX.legs[leg].events[o];
            const ey = logY.legs[leg].events[o];
            const xWon = ex.winner === xId, yWon = ey.winner === yId;
            const oppWonX = ex.winner === opp, oppWonY = ey.winner === opp;
            if (xWon !== yWon || oppWonX !== oppWonY || ex.profit !== ey.profit) {
              changedOrders.push({
                opponent: opp, seed, leg: leg + 1, order: ex.order, size: ex.size, ceiling: ex.ceiling,
                xBid: ex.bids[xId], yBid: ey.bids[yId], oppBidVsX: ex.bids[opp], oppBidVsY: ey.bids[opp],
                xResult: xWon ? "won +" + ex.profit : oppWonX ? "lost" : "unfilled",
                yResult: yWon ? "won +" + ey.profit : oppWonY ? "lost" : "unfilled",
              });
            }
          }
        }
      }
    }
    return {
      x: xId, y: yId, opponents: opponentIds.slice(), seedBase: String(seedBase), seedCount: count,
      series, changedOrders,
      summary: { xLeague, yLeague, xScore, yScore, scoreDiff: yScore - xScore, changedOrderCount: changedOrders.length },
    };
  }

  return {
    ORDER_COUNT, START_CAPACITY, COST_PER_UNIT, BOTS, botById,
    generateOrders, validateBid, resolveOrder, runDuel, parseDuelLog,
    runLeaderboard, compareVersions, logHash, canonical,
  };
});
