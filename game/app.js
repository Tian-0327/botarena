"use strict";
(function () {
  const E = window.BotArena;
  const $ = (id) => document.getElementById(id);
  const nameOf = (id) => (E.botById[id] ? E.botById[id].name : id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function fillBotSelect(el, selected) {
    el.innerHTML = E.BOTS.map((b) =>
      `<option value="${b.id}"${b.id === selected ? " selected" : ""}>${esc(b.name)}</option>`).join("");
  }
  ["arena-a", "replay-a"].forEach((id) => fillBotSelect($(id), "taktik"));
  ["arena-b", "replay-b"].forEach((id) => fillBotSelect($(id), "sprint"));
  fillBotSelect($("compare-x"), "sprint");
  fillBotSelect($("compare-y"), "sprint-v2");
  fillBotSelect($("compare-opp1"), "marge");
  fillBotSelect($("compare-opp2"), "taktik");
  fillBotSelect($("compare-opp3"), "zufall-fix");

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => showScreen(tab.dataset.screen));
  });
  function showScreen(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.screen === name));
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
  }

  /* ---------- shared duel rendering ---------- */
  function flatEvents(log) {
    const out = [];
    log.legs.forEach((leg) => leg.events.forEach((e) => out.push(e)));
    return out;
  }

  function stateAt(log, cursor) {
    // cursor = number of revealed events (0..60)
    const events = flatEvents(log);
    const totals = { [log.bots.A]: 0, [log.bots.B]: 0 };
    let legScores = { [log.bots.A]: 0, [log.bots.B]: 0 };
    let capacities = { [log.bots.A]: E.START_CAPACITY, [log.bots.B]: E.START_CAPACITY };
    let current = null;
    for (let i = 0; i < cursor && i < events.length; i++) {
      const e = events[i];
      if (e.order === 1) { // new leg resets capacity and leg score
        capacities = { [log.bots.A]: E.START_CAPACITY, [log.bots.B]: E.START_CAPACITY };
        legScores = { [log.bots.A]: 0, [log.bots.B]: 0 };
      }
      capacities = Object.assign({}, e.capacityAfter);
      legScores = Object.assign({}, e.scoreAfter);
      current = e;
    }
    totals[log.bots.A] = (cursor > 30 ? log.legs[0].score[log.bots.A] : 0) + (cursor > 30 ? legScores[log.bots.A] : legScores[log.bots.A]);
    totals[log.bots.B] = (cursor > 30 ? log.legs[0].score[log.bots.B] : 0) + (cursor > 30 ? legScores[log.bots.B] : legScores[log.bots.B]);
    if (cursor <= 30) { totals[log.bots.A] = legScores[log.bots.A]; totals[log.bots.B] = legScores[log.bots.B]; }
    const leg = cursor === 0 ? 1 : current.leg;
    const seats = log.legs[leg - 1].seats;
    return { events, current, totals, legScores, capacities, leg, seats };
  }

  function renderScoreboard(el, log, cursor) {
    const st = stateAt(log, cursor);
    const card = (botId, seatIdx) => `
      <div class="bot-card seat${seatIdx + 1}">
        <div class="seat">Seat ${seatIdx + 1}${seatIdx === 0 ? " · tie priority" : ""}</div>
        <div class="name">${esc(nameOf(botId))}</div>
        <div class="score">${st.totals[botId]}</div>
        <div class="sub">total score · leg ${st.leg} score ${st.legScores[botId]}</div>
        <div class="sub">Capacity left: <b>${st.capacities[botId]}</b> / ${E.START_CAPACITY}</div>
        <div class="capbar"><i style="width:${(st.capacities[botId] / E.START_CAPACITY) * 100}%"></i></div>
      </div>`;
    const done = cursor >= 60;
    const verdict = done
      ? (log.winner ? `${esc(nameOf(log.winner))} wins ${log.totals[log.bots.A]}–${log.totals[log.bots.B]}` : `Draw ${log.totals[log.bots.A]}–${log.totals[log.bots.B]}`)
      : `Leg ${st.leg} of 2`;
    el.innerHTML = card(st.seats[0], 0) +
      `<div class="vs">VS<span class="leg">${verdict}</span></div>` + card(st.seats[1], 1);
    return st;
  }

  function renderOrder(el, log, cursor) {
    const st = stateAt(log, cursor);
    if (!st.current) {
      const first = log.orders[0];
      el.innerHTML = `<h2>Ready</h2><p class="order-big">Order 1 of 30 · leg 1</p>
        <p class="why">Size ${first.size} · ceiling ${first.ceiling} · cost ${first.cost}. Press Play or Step forward to reveal both sealed bids.</p>
        <p class="meta">Seed <code>${esc(log.seed)}</code> · duel-log hash <span class="hash">${log.hash.slice(0, 12)}</span></p>`;
      return st;
    }
    const e = st.current;
    const bidBox = (botId) => {
      const bid = e.bids[botId];
      const won = e.winner === botId;
      return `<div class="bid-box${won ? " winner" : ""}">
        <div class="who">${esc(nameOf(botId))}</div>
        <div class="bid">${bid === null ? "pass" : bid}</div>
        <div class="tag">${won ? "won · +" + e.profit : e.valid[botId] ? "valid bid" : "no valid bid"}</div>
      </div>`;
    };
    el.innerHTML = `<h2>Order ${e.order} of 30 · leg ${e.leg}</h2>
      <p class="order-big">Size ${e.size} · ceiling ${e.ceiling} · cost ${e.cost}</p>
      <div class="bid-row">${bidBox(e.seats[0])}${bidBox(e.seats[1])}</div>
      <p class="why">${esc(e.reason)}</p>
      <p class="meta">Seed <code>${esc(log.seed)}</code> · duel-log hash <span class="hash">${log.hash.slice(0, 12)}</span></p>`;
    return st;
  }

  function renderTable(el, log, cursor) {
    const events = flatEvents(log);
    let html = "<tr><th>Leg</th><th>#</th><th>Size</th><th>Ceiling</th><th>Cost</th>" +
      `<th>${esc(nameOf(log.bots.A))} bid</th><th>${esc(nameOf(log.bots.B))} bid</th><th>Winner</th><th>Profit</th><th>Capacity A/B</th><th>Score A/B</th></tr>`;
    events.forEach((e, i) => {
      if (e.order === 1) html += `<tr class="leg-head"><td colspan="11">Leg ${e.leg} — seats: ${esc(nameOf(e.seats[0]))} (seat 1) vs ${esc(nameOf(e.seats[1]))} (seat 2)</td></tr>`;
      const revealed = i < cursor;
      const bid = (id) => !revealed ? "·" : e.bids[id] === null ? '<span class="pass">pass</span>' : e.bids[id];
      html += `<tr class="${i === cursor - 1 ? "current" : ""}"><td>${e.leg}</td><td>${e.order}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>` +
        `<td>${bid(log.bots.A)}</td><td>${bid(log.bots.B)}</td>` +
        `<td>${revealed ? (e.winner ? `<span class="win">${esc(nameOf(e.winner))}</span>` : '<span class="pass">unfilled</span>') : "·"}</td>` +
        `<td>${revealed && e.winner ? "+" + e.profit : "·"}</td>` +
        `<td>${revealed ? e.capacityAfter[log.bots.A] + " / " + e.capacityAfter[log.bots.B] : "·"}</td>` +
        `<td>${revealed ? e.scoreAfter[log.bots.A] + " / " + e.scoreAfter[log.bots.B] : "·"}</td></tr>`;
    });
    el.innerHTML = html;
    const cur = el.querySelector("tr.current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }

  /* ---------- Arena ---------- */
  let arenaLog = null, arenaCursor = 0, playTimer = null;
  function renderArena() {
    renderScoreboard($("arena-scoreboard"), arenaLog, arenaCursor);
    renderOrder($("arena-order"), arenaLog, arenaCursor);
    renderTable($("arena-table"), arenaLog, arenaCursor);
    $("arena-progress").value = arenaCursor;
    $("arena-progress-label").textContent = arenaCursor + " / 60 orders revealed";
    $("arena-meta").innerHTML = `Seed <code>${esc(arenaLog.seed)}</code> · duel-log hash <span class="hash">${arenaLog.hash.slice(0, 12)}</span>`;
  }
  function newArenaDuel(step) {
    stopPlay();
    arenaLog = E.runDuel($("arena-a").value, $("arena-b").value, $("arena-seed").value || "arena-42");
    arenaCursor = Math.max(0, Math.min(60, step || 0));
    renderArena();
  }
  function stopPlay() { if (playTimer) { clearInterval(playTimer); playTimer = null; } $("arena-play").textContent = "▶ Play"; }
  $("arena-new").addEventListener("click", () => newArenaDuel(0));
  $("arena-forward").addEventListener("click", () => { stopPlay(); arenaCursor = Math.min(60, arenaCursor + 1); renderArena(); });
  $("arena-back").addEventListener("click", () => { stopPlay(); arenaCursor = Math.max(0, arenaCursor - 1); renderArena(); });
  $("arena-progress").addEventListener("input", (ev) => { stopPlay(); arenaCursor = Number(ev.target.value); renderArena(); });
  $("arena-pause").addEventListener("click", stopPlay);
  $("arena-play").addEventListener("click", () => {
    if (playTimer) { stopPlay(); return; }
    if (arenaCursor >= 60) arenaCursor = 0;
    $("arena-play").textContent = "⏸ Playing…";
    playTimer = setInterval(() => {
      arenaCursor = Math.min(60, arenaCursor + 1);
      renderArena();
      if (arenaCursor >= 60) stopPlay();
    }, 650);
  });

  /* ---------- Replay ---------- */
  let replayLog = null, replayCursor = 0;
  function renderReplay() {
    renderScoreboard($("replay-scoreboard"), replayLog, replayCursor);
    const st = renderOrder($("replay-order"), replayLog, replayCursor);
    renderTable($("replay-table"), replayLog, replayCursor);
    $("replay-progress").value = replayCursor;
    $("replay-progress-label").textContent = replayCursor + " / 60 orders revealed";
    $("replay-meta").innerHTML = `Seed <code>${esc(replayLog.seed)}</code> · duel-log hash <span class="hash">${replayLog.hash.slice(0, 12)}</span> · final ${replayLog.totals[replayLog.bots.A]}–${replayLog.totals[replayLog.bots.B]}${replayLog.winner ? " · " + esc(nameOf(replayLog.winner)) + " won" : " · draw"}`;
    $("replay-why").textContent = st.current
      ? `Leg ${st.current.leg}, order ${st.current.order}: ${st.current.reason}` +
        (st.current.winner ? ` ${nameOf(st.current.winner)} spent ${st.current.size} capacity and earned ${st.current.profit} points (bid ${st.current.bids[st.current.winner]} − cost ${st.current.cost}).` : " Nobody spent capacity or scored.")
      : "Step forward to walk through the finished duel order by order.";
  }
  function openReplay(step) {
    replayLog = E.runDuel($("replay-a").value, $("replay-b").value, $("replay-seed").value || "arena-42");
    replayCursor = Math.max(0, Math.min(60, step || 0));
    renderReplay();
  }
  $("replay-open").addEventListener("click", () => openReplay(0));
  $("replay-forward").addEventListener("click", () => { replayCursor = Math.min(60, replayCursor + 1); renderReplay(); });
  $("replay-back").addEventListener("click", () => { replayCursor = Math.max(0, replayCursor - 1); renderReplay(); });
  $("replay-progress").addEventListener("input", (ev) => { replayCursor = Number(ev.target.value); renderReplay(); });

  /* ---------- Leaderboard ---------- */
  function runLeague() {
    const result = E.runLeaderboard($("league-seed").value || "league-7", Number($("league-count").value));
    $("league-table").innerHTML =
      "<tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Average score</th><th>Total score</th></tr>" +
      result.rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(nameOf(r.bot))}</b></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.leaguePoints}</b></td><td>${r.averageScore}</td><td>${r.totalScore}</td></tr>`).join("");
    $("league-matches").innerHTML =
      "<tr><th>Seed</th><th>Bot A</th><th>Bot B</th><th>Score</th><th>Winner</th><th>Log hash</th></tr>" +
      result.matches.map((m) => `<tr><td><code>${esc(m.seed)}</code></td><td>${esc(nameOf(m.a))}</td><td>${esc(nameOf(m.b))}</td><td>${m.totals[m.a]}–${m.totals[m.b]}</td><td>${m.winner ? `<span class="win">${esc(nameOf(m.winner))}</span>` : "draw"}</td><td><span class="hash">${m.hash.slice(0, 12)}</span></td></tr>`).join("");
  }
  $("league-run").addEventListener("click", runLeague);

  /* ---------- Version comparison ---------- */
  function runCompare() {
    const x = $("compare-x").value, y = $("compare-y").value;
    const opps = [$("compare-opp1").value, $("compare-opp2").value, $("compare-opp3").value];
    const r = E.compareVersions(x, y, opps, $("compare-seed").value || "cmp-3", 5);
    const s = r.summary;
    $("compare-summary").innerHTML = `<h2>${esc(nameOf(x))} vs ${esc(nameOf(y))} — identical opponents, identical seeds</h2>
      <div class="summary-cards">
        <div class="summary-card"><div class="k">${esc(nameOf(x))} league points</div><div class="v">${s.xLeague}</div><div class="k">total score ${s.xScore}</div></div>
        <div class="summary-card"><div class="k">${esc(nameOf(y))} league points</div><div class="v">${s.yLeague}</div><div class="k">total score ${s.yScore}</div></div>
        <div class="summary-card"><div class="k">Score difference (Y − X)</div><div class="v">${s.scoreDiff >= 0 ? "+" : ""}${s.scoreDiff}</div><div class="k">over ${r.series.length} duels each</div></div>
        <div class="summary-card"><div class="k">Orders with a changed result</div><div class="v">${s.changedOrderCount}</div><div class="k">listed below</div></div>
      </div>`;
    $("compare-table").innerHTML =
      `<tr><th>Opponent</th><th>Seed</th><th>${esc(nameOf(x))}</th><th>Outcome</th><th>${esc(nameOf(y))}</th><th>Outcome</th><th>Diff (Y−X)</th></tr>` +
      r.series.map((row) => `<tr><td>${esc(nameOf(row.opponent))}</td><td><code>${esc(row.seed)}</code></td><td>${row.xScore}–${row.oppScoreVsX}</td><td>${row.xOutcome}</td><td>${row.yScore}–${row.oppScoreVsY}</td><td>${row.yOutcome}</td><td>${row.scoreDiff >= 0 ? "+" : ""}${row.scoreDiff}</td></tr>`).join("");
    $("compare-changed").innerHTML =
      `<tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>Order</th><th>Size / ceiling</th><th>${esc(nameOf(x))} bid → result</th><th>${esc(nameOf(y))} bid → result</th></tr>` +
      r.changedOrders.slice(0, 120).map((c) => `<tr><td>${esc(nameOf(c.opponent))}</td><td><code>${esc(c.seed)}</code></td><td>${c.leg}</td><td>${c.order}</td><td>${c.size} / ${c.ceiling}</td><td>${c.xBid === null ? "pass" : c.xBid} → ${esc(c.xResult)}</td><td>${c.yBid === null ? "pass" : c.yBid} → ${esc(c.yResult)}</td></tr>`).join("") +
      (r.changedOrders.length > 120 ? `<tr><td colspan="7">…and ${r.changedOrders.length - 120} more changed orders.</td></tr>` : "");
  }
  $("compare-run").addEventListener("click", runCompare);

  /* ---------- Developer: export / import ---------- */
  $("bot-list").innerHTML = E.BOTS.map((b) =>
    `<div class="bot-entry"><b>${esc(b.name)}</b> <span>v${esc(b.version)} — ${esc(b.blurb)}</span></div>`).join("");

  $("export-log").addEventListener("click", () => {
    $("log-json").value = JSON.stringify(arenaLog, null, 2);
    $("log-status").textContent = `Exported ${nameOf(arenaLog.bots.A)} vs ${nameOf(arenaLog.bots.B)}, seed ${arenaLog.seed}, hash ${arenaLog.hash.slice(0, 12)}.`;
  });
  $("download-log").addEventListener("click", () => {
    if (!$("log-json").value) $("export-log").click();
    const blob = new Blob([$("log-json").value], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-${arenaLog.seed}-${arenaLog.hash.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  function importLogText(text) {
    try {
      const log = E.parseDuelLog(text);
      replayLog = log;
      replayCursor = 60;
      $("replay-a").value = log.bots.A;
      $("replay-b").value = log.bots.B;
      $("replay-seed").value = log.seed;
      renderReplay();
      showScreen("replay");
      $("log-status").textContent = "Imported and hash-verified.";
    } catch (err) {
      $("log-status").textContent = "Import failed: " + err.message;
      showScreen("developer");
    }
  }
  $("import-log").addEventListener("click", () => importLogText($("log-json").value));
  $("import-file").addEventListener("change", (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    file.text().then(importLogText);
  });

  /* ---------- initial state + URL presets (used for screenshots) ---------- */
  const params = new URLSearchParams(location.search);
  const setIf = (id, key) => { if (params.get(key)) $(id).value = params.get(key); };
  setIf("arena-a", "a"); setIf("arena-b", "b"); setIf("arena-seed", "seed");
  setIf("replay-a", "a"); setIf("replay-b", "b"); setIf("replay-seed", "seed");
  setIf("league-seed", "seed"); setIf("compare-seed", "seed");
  setIf("compare-x", "x"); setIf("compare-y", "y");
  const step = Number(params.get("step") || 0);
  newArenaDuel(step);
  openReplay(step);
  runLeague();
  runCompare();
  const screen = params.get("screen");
  if (screen && ["arena", "replay", "leaderboard", "compare", "developer"].includes(screen)) showScreen(screen);
})();
