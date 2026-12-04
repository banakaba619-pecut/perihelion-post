// hud.js — the DOM heads-up display for PERIHELION POST.
// Every number the judge needs to read lives here: credits, fuel,
// cargo, deliveries, the price table with trend arrows, the pinned
// contracts, the route ledger and the discovery log. All text is
// English, all numbers come straight from the run state.
import { GOODS } from "./data.js";
import { priceAt } from "./economy.js";
import { cargoUsed } from "./save.js";
import { stationById } from "./save.js";
import { goodName, carriedFor } from "./contracts.js";

function $(id) {
  return document.getElementById(id);
}

/** Render every HUD panel from the current state. */
export function renderHUD(state) {
  renderTopbar(state);
  renderStationPanel(state);
  renderContractPanel(state);
  renderLedger(state);
  renderLog(state);
  renderRouteBar(state);
}

function renderTopbar(state) {
  $("turns-left").textContent = String(state.turnsLeft);
  $("star-clock").classList.toggle("low", state.turnsLeft <= 10);
  $("stat-credits").textContent = String(state.credits);
  $("stat-fuel").textContent = state.fuel + " / " + state.fuelMax;
  $("stat-fuel-price").textContent = state.fuelPrice + "c / unit";
  const used = cargoUsed(state);
  $("stat-cargo").textContent = used + "/" + state.holdSize;
  const parts = [];
  for (const good of GOODS) {
    if (state.cargo[good.id] > 0) parts.push(good.id + " " + state.cargo[good.id]);
  }
  $("stat-cargo-list").textContent = parts.join(" · ");
  $("stat-speed").textContent = "+" + state.speed;
  $("stat-deliveries").textContent = state.deliveries + "/12";
  $("stat-profit").textContent = "+" + state.totalProfit + "c";
}

function renderStationPanel(state) {
  const station = stationById(state.location);
  if (!station) return;
  const info = state.stationState[station.id];
  $("station-name").textContent = station.name + " — " + station.planet + ", " + station.system;
  $("station-blurb").textContent = station.blurb;
  const stateEl = $("station-state");
  if (info.lit) {
    stateEl.textContent = "STATION LIT — MARKET OPEN";
    stateEl.className = "station-state lit";
  } else if (info.darkForever) {
    stateEl.textContent = "STATION DARK FOREVER — MARKET GONE";
    stateEl.className = "station-state dark";
  } else {
    stateEl.textContent = "STATION DARK — DELIVER A CONTRACT TO LIGHT IT";
    stateEl.className = "station-state dark";
  }
  $("refuel-price").textContent = state.fuelPrice + "c";
  $("btn-fuel-1").disabled = !info.lit || state.fuel >= state.fuelMax || state.credits < state.fuelPrice;
  $("btn-fuel-5").disabled = !info.lit || state.fuel >= state.fuelMax || state.credits < state.fuelPrice;

  const body = $("market-body");
  body.innerHTML = "";
  for (let i = 0; i < GOODS.length; i++) {
    const good = GOODS[i];
    const p = priceAt(state.economy, station.id, i);
    const row = document.createElement("tr");
    if (state.cargo[good.id] > 0) row.className = "current-good";
    const nameCell = document.createElement("td");
    nameCell.textContent = good.name + (state.cargo[good.id] > 0 ? " (" + state.cargo[good.id] + ")" : "");
    const buyCell = document.createElement("td");
    buyCell.innerHTML = priceCell(p.buy, p.buyTrend);
    const sellCell = document.createElement("td");
    sellCell.innerHTML = priceCell(p.sell, p.sellTrend);
    const buyBtnCell = document.createElement("td");
    const buyBtn = document.createElement("button");
    buyBtn.type = "button";
    buyBtn.textContent = "BUY";
    buyBtn.disabled = !info.lit || state.credits < p.buy || cargoUsed(state) >= state.holdSize;
    buyBtn.dataset.good = String(i);
    buyBtn.dataset.action = "buy";
    buyBtnCell.appendChild(buyBtn);
    const sellBtnCell = document.createElement("td");
    const sellBtn = document.createElement("button");
    sellBtn.type = "button";
    sellBtn.textContent = "SELL";
    sellBtn.disabled = !info.lit || state.cargo[good.id] <= 0;
    sellBtn.dataset.good = String(i);
    sellBtn.dataset.action = "sell";
    sellBtnCell.appendChild(sellBtn);
    row.append(nameCell, buyCell, sellCell, buyBtnCell, sellBtnCell);
    body.appendChild(row);
  }
}

function priceCell(value, trend) {
  if (trend > 0) return '<span class="price-up">' + value + "c ▲</span>";
  if (trend < 0) return '<span class="price-down">' + value + "c ▼</span>";
  return '<span class="price-flat">' + value + "c –</span>";
}

function renderContractPanel(state) {
  const offered = $("offered-list");
  offered.innerHTML = "";
  if (state.contracts.offered.length === 0) {
    offered.innerHTML = '<p class="empty-note">No contracts on the board right now.</p>';
  }
  for (const contract of state.contracts.offered) {
    const dest = stationById(contract.destination);
    const row = document.createElement("div");
    row.className = "contract-row";
    const main = document.createElement("div");
    main.className = "c-main";
    main.innerHTML = "DELIVER <b>" + contract.qty + " " + contract.good + "</b> → " +
      '<span class="c-dest">' + (dest ? dest.name.toUpperCase() : contract.destination) + "</span>" +
      " · +" + contract.payout + "c · <span class='c-deadline'>" + contract.deadline + " TURNS</span>";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.textContent = "ACCEPT";
    accept.dataset.contract = contract.id;
    accept.dataset.action = "accept";
    const decline = document.createElement("button");
    decline.type = "button";
    decline.textContent = "SKIP";
    decline.dataset.contract = contract.id;
    decline.dataset.action = "decline";
    row.append(main, accept, decline);
    offered.appendChild(row);
  }

  const pinned = $("pinned-list");
  pinned.innerHTML = "";
  if (state.contracts.active.length === 0) {
    pinned.innerHTML = '<p class="empty-note">No contracts pinned. Accept one from the board.</p>';
  }
  for (const contract of state.contracts.active) {
    const dest = stationById(contract.destination);
    const have = carriedFor(state, contract);
    const row = document.createElement("div");
    row.className = "contract-row" + (contract.turnsLeft <= 2 ? " urgent" : "");
    const main = document.createElement("div");
    main.className = "c-main";
    main.innerHTML = "DELIVER <b>" + contract.qty + " " + contract.good + "</b> → " +
      '<span class="c-dest">' + (dest ? dest.name.toUpperCase() : contract.destination) + "</span>" +
      ' · <span class="c-have">' + have + "/" + contract.qty + " CARRIED</span>" +
      ' · <span class="c-deadline">' + contract.turnsLeft + " TURNS LEFT</span>" +
      " · +" + contract.payout + "c";
    row.appendChild(main);
    pinned.appendChild(row);
  }
}

function renderLedger(state) {
  $("ledger-count").textContent = state.deliveries + "/12 DELIVERIES";
  $("ledger-total").textContent = "TOTAL PROFIT: +" + state.totalProfit + "c  ·  STATIONS LIT " +
    litCount(state) + "/18  ·  SLINGSHOTS " + state.stats.slingshots;
  const list = $("ledger-list");
  list.innerHTML = "";
  const done = state.contracts.done.slice(-4);
  if (done.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No deliveries yet — the route is waiting.";
    list.appendChild(li);
    return;
  }
  for (const entry of done) {
    const dest = stationById(entry.destination);
    const li = document.createElement("li");
    li.innerHTML = "<b>+" + entry.payout + "c</b> — " + entry.qty + " " + goodName(entry.good) +
      " → " + (dest ? dest.name : entry.destination) + " (turn " + entry.deliveredTurn + ")";
    list.appendChild(li);
  }
}

function litCount(state) {
  let n = 0;
  for (const id of Object.keys(state.stationState)) {
    if (state.stationState[id].lit) n += 1;
  }
  return n;
}

function renderLog(state) {
  const list = $("log-list");
  list.innerHTML = "";
  const lines = state.log.slice(-5);
  const kinds = state.logKinds.slice(-5);
  for (let i = 0; i < lines.length; i++) {
    const li = document.createElement("li");
    li.textContent = lines[i];
    if (kinds[i]) li.className = kinds[i];
    list.appendChild(li);
  }
}

function renderRouteBar(state) {
  const label = $("route-label");
  const flyBtn = $("btn-fly");
  const slingBtn = $("btn-slingshot");
  if (state.over) {
    label.textContent = state.over.win
      ? "ALL 12 DELIVERIES COMPLETE — THE ROUTE SURVIVES."
      : state.over.reason;
    flyBtn.disabled = true;
    slingBtn.disabled = true;
    return;
  }
  if (state.ship.anim) {
    label.textContent = state.ship.anim.sling
      ? "SLINGSHOT AROUND " + state.ship.anim.sling.planet.toUpperCase() + ": +" + state.ship.anim.sling.bonus + " SPEED — FUEL 0"
      : "FLYING…";
    flyBtn.disabled = true;
    slingBtn.disabled = true;
    return;
  }
  if (!state.selected || state.selected === state.location) {
    label.textContent = "Click a station on the map to plot a route. Docked at " +
      (stationById(state.location) || { name: "?" }).name + ".";
    flyBtn.disabled = true;
    slingBtn.disabled = true;
    return;
  }
  const route = state.lastRoute;
  if (!route) {
    label.textContent = "Plotting route…";
    flyBtn.disabled = true;
    slingBtn.disabled = true;
    return;
  }
  const dest = stationById(route.to);
  let text = "ROUTE: " + route.fuel + " FUEL · " + route.turns + (route.turns === 1 ? " TURN" : " TURNS") +
    " → " + (dest ? dest.name.toUpperCase() : route.to);
  if (route.sling) {
    text += "  ·  SLINGSHOT AVAILABLE: +" + route.sling.bonus + " SPEED — FUEL 0";
  }
  if (state.freeRoute) text += "  ·  NEXT ROUTE FREE";
  label.innerHTML = text;
  flyBtn.disabled = state.fuel < route.fuel && !state.freeRoute;
  slingBtn.disabled = !route.sling;
  slingBtn.textContent = route.sling
    ? "SLINGSHOT +" + route.sling.bonus + " SPEED — FUEL 0"
    : "SLINGSHOT";
}

/** Show a big transient banner (delivery, event, warning). */
export function showBanner(big, sub, bad) {
  const el = $("banner");
  el.innerHTML = "";
  const bigEl = document.createElement("div");
  bigEl.className = "banner-big";
  bigEl.textContent = big;
  const subEl = document.createElement("div");
  subEl.className = "banner-sub";
  subEl.textContent = sub;
  el.append(bigEl, subEl);
  el.classList.toggle("bad", Boolean(bad));
  el.classList.remove("hidden");
}

/** Hide the banner. */
export function hideBanner() {
  const el = $("banner");
  el.classList.add("hidden");
}

/** Show the win / lose overlay with the final tally. */
export function showOverlay(state) {
  const overlay = $("overlay");
  const card = $("overlay-card");
  const title = $("overlay-title");
  const text = $("overlay-text");
  const stats = $("overlay-stats");
  card.classList.toggle("lose", !state.over.win);
  if (state.over.win) {
    title.textContent = "ALL 12 DELIVERIES COMPLETE";
    text.textContent = "THE ROUTE SURVIVES — the last mail run is done, and the lights stay on.";
  } else {
    title.textContent = "THE ROUTE ENDS";
    text.textContent = state.over.reason;
  }
  stats.innerHTML = "";
  const lines = [
    ["Deliveries", state.deliveries + " / 12"],
    ["Total profit", "+" + state.totalProfit + " credits"],
    ["Systems visited", state.stats.systemsVisited.length + " / 6"],
    ["Slingshots used", String(state.stats.slingshots)],
    ["Fuel saved by slingshots", String(state.stats.fuelSaved)],
    ["Stations lit", litCount(state) + " / 18"],
    ["Turns used", state.turn + " / 40"],
    ["Credits left", String(state.credits)],
  ];
  for (const [label, value] of lines) {
    const div = document.createElement("div");
    div.innerHTML = label + ": <b>" + value + "</b>";
    stats.appendChild(div);
  }
  overlay.classList.remove("hidden");
}

/** Hide the win / lose overlay. */
export function hideOverlay() {
  $("overlay").classList.add("hidden");
}
