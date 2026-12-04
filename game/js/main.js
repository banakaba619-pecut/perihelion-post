// main.js — boot, turn engine, input, events and shot staging for
// PERIHELION POST. The game is turn-based: every flight costs fuel
// and turns, every turn drifts the prices and ticks the contract
// deadlines, and every fifth turn the system throws an event at the
// courier. Win: 12 deliveries. Lose: out of fuel with no credits to
// refuel, or the star dims with fewer than 12 deliveries.
import {
  GAME_TITLE, GAME_SUBTITLE, GAME_NUMBERS, GOODS, STATIONS,
  TURN_LIMIT, LOG_FLAVOUR,
} from "./data.js";
import { createRunState, resetRunState, cargoUsed, stationById } from "./save.js";
import {
  initEconomy, driftPrices, buyGood, sellGood, buyFuel,
  cheapestStationFor, workedExample,
} from "./economy.js";
import {
  refreshOffers, acceptContract, declineContract, tickContracts,
  deliverAtStation,
} from "./contracts.js";
import {
  stationPosition, routeFor, startFlight, flightPosition,
} from "./ship.js";
import { drawMap, canvasToWorld, stationAtPoint } from "./map.js";
import { renderHUD, showBanner, hideBanner, showOverlay, hideOverlay } from "./hud.js";

const params = new URLSearchParams(location.search);
const SEED = Number(params.get("seed") || "1") || 1;
const SHOT = params.get("shot") || null;

let state = createRunState(SEED);
state.economy = initEconomy();
state.shotMode = SHOT !== null;

let audioCtx = null;
let bannerTimer = 0;

/* ------------------------------------------------------------------ */
/* Logging                                                             */
/* ------------------------------------------------------------------ */

function logLine(text, kind) {
  state.log.push(text);
  state.logKinds.push(kind || "");
  if (state.log.length > 40) {
    state.log.shift();
    state.logKinds.shift();
  }
}

/* ------------------------------------------------------------------ */
/* Audio: tiny WebAudio blips, off by default (screenshots stay quiet) */
/* ------------------------------------------------------------------ */

function blip(freq, ms) {
  if (state.muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + ms / 1000);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000);
  } catch (err) {
    // Audio is decoration; a blocked context never breaks the game.
  }
}

/* ------------------------------------------------------------------ */
/* Turn engine                                                         */
/* ------------------------------------------------------------------ */

function advanceTurns(count) {
  for (let i = 0; i < count; i++) {
    if (state.over) return;
    state.turn += 1;
    state.turnsLeft = TURN_LIMIT - state.turn;
    const before = state.economy.prices[state.location].map((r) => r.buy);
    driftPrices(state.economy, state.rng, 1);
    logPriceSwings(before);
    tickContracts(state, logLine);
    if (state.turn % 5 === 0) fireEvent();
    if (state.turnsLeft <= 0 && state.deliveries < 12) {
      endRun(false, "THE STAR WENT DARK WITH ONLY " + state.deliveries + " OF 12 DELIVERIES DONE. THE ROUTE IS LOST.");
      return;
    }
  }
}

function logPriceSwings(before) {
  const rows = state.economy.prices[state.location];
  const station = stationById(state.location);
  for (let i = 0; i < GOODS.length; i++) {
    const oldPrice = before[i];
    const change = (rows[i].buy - oldPrice) / oldPrice;
    if (Math.abs(change) >= 0.2) {
      const dir = change > 0 ? "JUMP" : "CRASH";
      const pct = Math.round(Math.abs(change) * 100);
      logLine(GOODS[i].name.toUpperCase() + " PRICES " + dir + " " + pct + " PERCENT AT " +
        station.name.toUpperCase() + ". THE MARKET NEVER SLEEPS.");
    }
  }
}

/** One of six seeded events, every fifth turn. */
function fireEvent() {
  state.eventsFired += 1;
  const roll = Math.floor(state.rng() * 6);
  const station = stationById(state.location);
  if (roll === 0) {
    const lost = Math.min(2, state.fuel);
    state.fuel -= lost;
    logLine("A SOLAR FLARE WASHES OVER THE SYSTEM. SHIELDS HOLD, BUT " + lost + " FUEL IS LOST TO THE STORM.", "bad");
    showBanner("SOLAR FLARE", "Shields hold — " + lost + " fuel lost to the storm.", true);
  } else if (roll === 1) {
    driftPrices(state.economy, state.rng, 2);
    logLine("A DUST STORM SWEEPS THE TRADE LANES. PRICES SWING WILDLY AT EVERY STATION.", "bad");
    showBanner("DUST STORM", "Prices swing wildly at every station.", true);
  } else if (roll === 2) {
    const gi = Math.floor(state.rng() * GOODS.length);
    const good = GOODS[gi];
    if (cargoUsed(state) + 2 <= state.holdSize) {
      state.cargo[good.id] += 2;
      logLine("A DERELICT HAULER DRIFTS PAST, DARK AND SILENT. ITS CARGO BAY IS OPEN — YOU SALVAGE 2 " + good.name.toUpperCase() + ".", "good");
      showBanner("DERELICT HAULER", "Salvaged 2 " + good.name + " from the wreck.", false);
    } else {
      state.credits += 30;
      logLine("A DERELICT HAULER DRIFTS PAST. YOUR HOLD IS FULL, SO YOU STRIP 30 CREDITS OF SCRAP INSTEAD.", "good");
    }
  } else if (roll === 3) {
    state.freeRoute = true;
    logLine("THE NAV COMPUTER FINDS A SHORTER LANE BETWEEN TWO SYSTEMS. YOUR NEXT ROUTE COSTS NO FUEL.", "good");
    showBanner("SHORTCUT FOUND", "Your next route costs no fuel.", false);
  } else if (roll === 4) {
    if (cargoUsed(state) + 2 <= state.holdSize) {
      state.cargo.ICE += 2;
      logLine("COMET DUST RATTLES AGAINST THE HULL LIKE RAIN ON A TIN ROOF. YOU SCOOP 2 ICE FROM THE TAIL.", "good");
    } else {
      logLine("COMET DUST RATTLES AGAINST THE HULL. THE HOLD IS FULL — NOTHING TO SCOOP.", "");
    }
  } else {
    state.credits += 20;
    logLine("A MESSAGE ARRIVES FROM THE OLD POSTMASTER: BONUS PAY, 20 CREDITS. KEEP THE ROUTE ALIVE.", "good");
    showBanner("POSTMASTER BONUS", "+20 credits. Keep the route alive.", false);
  }
  if (!state.shotMode) {
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(hideBanner, 2600);
  }
}

/* ------------------------------------------------------------------ */
/* Flights                                                             */
/* ------------------------------------------------------------------ */

function selectStation(stationId) {
  if (state.over || state.ship.anim) return;
  if (stationId === state.location) {
    state.selected = null;
    state.lastRoute = null;
    renderHUD(state);
    return;
  }
  state.selected = stationId;
  state.lastRoute = routeFor(state, state.location, stationId);
  renderHUD(state);
}

function fly(useSlingshot) {
  if (state.over || state.ship.anim || !state.selected) return;
  const route = state.lastRoute || routeFor(state, state.location, state.selected);
  if (!route) return;
  if (useSlingshot && !route.sling) return;
  if (!useSlingshot && state.fuel < route.fuel) {
    logLine("NOT ENOUGH FUEL FOR THAT ROUTE. REFUEL OR TAKE A SLINGSHOT.");
    renderHUD(state);
    return;
  }
  if (useSlingshot) {
    logLine("SLINGSHOT AROUND " + route.sling.planet.toUpperCase() + ": +" + route.sling.bonus + " SPEED, 0 FUEL SPENT.", "good");
    blip(660, 180);
  } else {
    blip(330, 120);
  }
  startFlight(state, route, useSlingshot);
  renderHUD(state);
}

/** Check for deliveries at the docked station and celebrate them. */
function checkDeliveries() {
  const done = deliverAtStation(state, logLine);
  if (done.length > 0) {
    const first = done[0];
    const dest = stationById(first.contract.destination);
    showBanner("DELIVERED! +" + first.contract.payout + "c",
      (dest ? dest.name : first.contract.destination) + (first.wasDark ? " LIT" : "") +
      " · " + state.deliveries + "/12 DELIVERIES", false);
    blip(880, 220);
    if (!state.shotMode) {
      window.clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(hideBanner, 2600);
    }
    const flavour = LOG_FLAVOUR[state.flavourCursor % LOG_FLAVOUR.length];
    state.flavourCursor += 1;
    if (state.flavourCursor % 3 === 0) logLine(flavour);
  }
  if (state.deliveries >= 12) {
    endRun(true, "");
    return done;
  }
  if (state.fuel <= 0 && state.credits < state.fuelPrice) {
    endRun(false, "OUT OF FUEL WITH NO CREDITS TO REFUEL. THE COURIER DRIFTS, AND THE ROUTE GOES DARK.");
    return done;
  }
  return done;
}

/** Finish a flight: dock, spend the turns, deliver, check the end. */
function finishFlight() {
  const anim = state.ship.anim;
  if (!anim) return;
  const route = anim.route;
  state.ship.anim = null;
  state.location = route.to;
  const pos = stationPosition(route.to);
  if (pos) {
    state.ship.x = pos.x;
    state.ship.y = pos.y;
  }
  const station = stationById(route.to);
  if (station && !state.stats.systemsVisited.includes(station.system)) {
    state.stats.systemsVisited.push(station.system);
  }
  advanceTurns(route.turns);
  if (state.over) {
    renderHUD(state);
    return;
  }
  checkDeliveries();
  renderHUD(state);
}

function endRun(win, reason) {
  state.over = { win, reason };
  hideBanner();
  renderHUD(state);
  showOverlay(state);
  blip(win ? 990 : 180, 400);
}

/* ------------------------------------------------------------------ */
/* Trading actions                                                     */
/* ------------------------------------------------------------------ */

function trade(action, goodIndex) {
  if (state.over || state.ship.anim) return;
  const result = action === "buy" ? buyGood(state, goodIndex) : sellGood(state, goodIndex);
  logLine(result.text, result.ok ? "" : "bad");
  if (result.ok) blip(action === "buy" ? 520 : 440, 90);
  // Buying the last unit of a contract good while docked at its
  // destination completes the delivery on the spot.
  if (result.ok && action === "buy") checkDeliveries();
  renderHUD(state);
}

function refuel(units) {
  if (state.over || state.ship.anim) return;
  const result = buyFuel(state, units);
  logLine(result.text, result.ok ? "" : "bad");
  if (result.ok) blip(600, 90);
  renderHUD(state);
}

/* ------------------------------------------------------------------ */
/* The courier bot: plays real turns through the same functions the   */
/* player uses. It stages screenshots and powers the self-check.      */
/* ------------------------------------------------------------------ */

function botFlyTo(destinationId) {
  const route = routeFor(state, state.location, destinationId);
  if (!route) return false;
  if (route.sling) {
    logLine("SLINGSHOT AROUND " + route.sling.planet.toUpperCase() + ": +" + route.sling.bonus + " SPEED, 0 FUEL SPENT.", "good");
    startFlight(state, route, true);
  } else {
    if (state.fuel < route.fuel) return false;
    startFlight(state, route, false);
  }
  // Synchronous completion: the bot never waits on animation.
  state.ship.anim.t = 1;
  finishFlight();
  return true;
}

/** One bot decision. Returns false when the bot has nothing to do. */
export function botStep() {
  if (state.over || state.ship.anim) return false;
  const station = stationById(state.location);
  const lit = station && state.stationState[station.id].lit;
  // Refuel when the tank is low and the station sells fuel.
  if (lit && state.fuel <= 5 && state.credits >= state.fuelPrice) {
    refuel(5);
    return true;
  }
  // Carry a contract we can finish: fly to its destination, or hand
  // the cargo over at once when already docked there.
  for (const contract of state.contracts.active) {
    if (state.cargo[contract.good] >= contract.qty) {
      if (state.location === contract.destination) {
        return checkDeliveries().length > 0;
      }
      return botFlyTo(contract.destination);
    }
  }
  // Fetch the goods for a pinned contract: buy at the cheapest lit market.
  for (const contract of state.contracts.active) {
    const need = contract.qty - state.cargo[contract.good];
    if (need <= 0) continue;
    const best = cheapestStationFor(state.economy, state, contract.good);
    if (!best) continue;
    if (state.location !== best.station.id) return botFlyTo(best.station.id);
    const gi = GOODS.findIndex((g) => g.id === contract.good);
    let bought = 0;
    for (let i = 0; i < need; i++) {
      const r = buyGood(state, gi);
      if (!r.ok) break;
      bought += 1;
    }
    if (bought > 0) {
      logLine("BOUGHT " + bought + " " + contract.good + " AT " + best.station.name.toUpperCase() + " FOR THE CONTRACT.");
      renderHUD(state);
      return true;
    }
    // Cannot afford it: sell whatever the hold carries here, then refuel.
    let sold = false;
    for (let i = 0; i < GOODS.length; i++) {
      if (state.cargo[GOODS[i].id] > 0) {
        sellGood(state, i);
        sold = true;
      }
    }
    if (sold) {
      renderHUD(state);
      return true;
    }
    return false;
  }
  // No active contract: take the best-paying offer on the board.
  if (state.contracts.offered.length > 0) {
    const best = state.contracts.offered.slice().sort((a, b) => b.payout - a.payout)[0];
    const r = acceptContract(state, best.id);
    logLine(r.text, r.ok ? "" : "bad");
    renderHUD(state);
    return r.ok;
  }
  return false;
}

/** Play the bot until a predicate holds or steps run out. */
export function autoPlay(maxSteps, stopWhen) {
  let steps = 0;
  while (steps < maxSteps && !state.over) {
    if (stopWhen && stopWhen(state)) break;
    if (!botStep()) break;
    steps += 1;
  }
  return steps;
}

/* ------------------------------------------------------------------ */
/* Shot staging: real play, frozen at the decisive frame               */
/* ------------------------------------------------------------------ */

function stageShot(name) {
  if (name === "cover") {
    // Fresh run, hold half full, one contract pinned.
    buyGood(state, 0);
    buyGood(state, 0);
    buyGood(state, 0);
    const r = acceptContract(state, "C01");
    logLine(r.text);
    selectStation("VESPER_STATION");
    renderHUD(state);
    drawMap(document.getElementById("map"), state);
  } else if (name === "play") {
    // Mid-run: play until turn 8+, then freeze mid-slingshot flight.
    // Clear any stale delivery banner first so this frame is only
    // about the flight.
    autoPlay(120, (s) => s.turn >= 8);
    hideBanner();
    const target = findSlingTarget();
    if (target) {
      const route = routeFor(state, state.location, target);
      logLine("SLINGSHOT AROUND " + route.sling.planet.toUpperCase() + ": +" + route.sling.bonus + " SPEED, 0 FUEL SPENT.", "good");
      startFlight(state, route, true);
      state.ship.anim.t = 0.5;
      state.ship.anim.paused = true;
    }
    renderHUD(state);
    drawMap(document.getElementById("map"), state);
  } else if (name === "feedback") {
    // Play until the first delivery lands; the banner stays up.
    autoPlay(120, (s) => s.deliveries >= 1);
    renderHUD(state);
    drawMap(document.getElementById("map"), state);
  } else if (name === "win") {
    // Play the whole run to the win screen.
    autoPlay(400, (s) => s.deliveries >= 12);
    renderHUD(state);
    drawMap(document.getElementById("map"), state);
  }
  window.__shotReady = true;
}

/** A reachable lit station with a slingshot on the way, for the play shot. */
function findSlingTarget() {
  for (const station of STATIONS) {
    if (station.id === state.location) continue;
    if (!state.stationState[station.id].lit) continue;
    const route = routeFor(state, state.location, station.id);
    if (route && route.sling) return station.id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Boot and input                                                      */
/* ------------------------------------------------------------------ */

function newRun() {
  resetRunState(state);
  state.economy = initEconomy();
  state.lastRoute = null;
  state.ship = { x: 0, y: 0, anim: null };
  const hub = stationPosition("PERIHELION_HUB");
  if (hub) {
    state.ship.x = hub.x;
    state.ship.y = hub.y;
  }
  hideOverlay();
  hideBanner();
  refreshOffers(state);
  logLine("ROUTE BRIEF: 12 DELIVERIES BEFORE THE STAR DIMS. 40 TURNS ON THE CLOCK.");
  logLine("PERIHELION HUB IS LIT. THE LAST MAIL ROUTE STARTS HERE.");
  logLine(LOG_FLAVOUR[LOG_FLAVOUR.length - 1]);
  renderHUD(state);
}

function bindInput() {
  const canvas = document.getElementById("map");
  canvas.addEventListener("click", (event) => {
    if (state.over || state.paused || state.ship.anim) return;
    const world = canvasToWorld(canvas, event.clientX, event.clientY);
    const hit = stationAtPoint(state, world);
    if (hit) selectStation(hit);
  });
  canvas.addEventListener("dblclick", () => {
    if (state.selected) fly(false);
  });
  document.getElementById("btn-fly").addEventListener("click", () => fly(false));
  document.getElementById("btn-slingshot").addEventListener("click", () => fly(true));
  document.getElementById("btn-fuel-1").addEventListener("click", () => refuel(1));
  document.getElementById("btn-fuel-5").addEventListener("click", () => refuel(5));
  document.getElementById("market-body").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    trade(btn.dataset.action, Number(btn.dataset.good));
  });
  document.getElementById("contract-panel").addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    if (btn.dataset.action === "accept") {
      const r = acceptContract(state, btn.dataset.contract);
      logLine(r.text, r.ok ? "" : "bad");
    } else if (btn.dataset.action === "decline") {
      const r = declineContract(state, btn.dataset.contract);
      logLine(r.text);
    }
    renderHUD(state);
  });
  document.getElementById("btn-pause").addEventListener("click", togglePause);
  document.getElementById("btn-mute").addEventListener("click", toggleMute);
  document.getElementById("btn-restart").addEventListener("click", () => newRun());
  document.getElementById("btn-again").addEventListener("click", () => newRun());
  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (key === "p" || key === "escape") togglePause();
    else if (key === "m") toggleMute();
    else if (key === "r") newRun();
    else if (key === "enter" && state.selected) fly(false);
  });
}

function togglePause() {
  if (state.over) return;
  state.paused = !state.paused;
  document.getElementById("pause-card").classList.toggle("hidden", !state.paused);
  document.getElementById("btn-pause").textContent = state.paused ? "RESUME (P)" : "PAUSE (P)";
}

function toggleMute() {
  state.muted = !state.muted;
  document.getElementById("btn-mute").textContent = state.muted ? "SOUND: OFF (M)" : "SOUND: ON (M)";
  if (!state.muted) blip(520, 90);
}

/** Animation loop: advances flights, redraws the map every frame. */
function frameLoop(last) {
  const now = performance.now();
  const dt = Math.min(100, now - last);
  if (state.ship.anim && !state.paused && !state.ship.anim.paused) {
    state.ship.anim.t += dt / state.ship.anim.duration;
    if (state.ship.anim.t >= 1) {
      state.ship.anim.t = 1;
      finishFlight();
    }
  }
  drawMap(document.getElementById("map"), state);
  if (!state.shotMode) requestAnimationFrame(() => frameLoop(now));
}

document.getElementById("game-title").textContent = GAME_TITLE;
document.getElementById("game-subtitle").textContent = GAME_SUBTITLE;
document.getElementById("game-numbers").textContent = GAME_NUMBERS.replaceAll(" | ", " · ");
if (SHOT) document.documentElement.classList.add("shot-mode");
bindInput();
newRun();
if (SHOT) {
  stageShot(SHOT);
} else {
  requestAnimationFrame(() => frameLoop(performance.now()));
}

// Probe handle: the self-check drives real play through these.
window.__perihelion = {
  state,
  botStep,
  autoPlay,
  botFlyTo,
  newRun,
  selectStation,
  fly,
  trade,
  refuel,
  workedExample,
};
window.__shotReady = SHOT ? window.__shotReady === true : false;
