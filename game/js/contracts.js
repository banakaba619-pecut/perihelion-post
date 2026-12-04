// contracts.js — delivery contracts for PERIHELION POST.
// A station posts a wanted cargo, a quantity, a payout and a turn
// deadline. Accepting pins it to the HUD. Delivering on time lights
// the station and pays out; missing the deadline turns the station
// dark forever and removes its market.
import { CONTRACTS, GOODS } from "./data.js";
import { stationById } from "./save.js";

const MAX_OFFERED = 3;
const MAX_ACTIVE = 3;

/** Fill the board up to three offered contracts from the unused pool. */
export function refreshOffers(state) {
  const used = new Set();
  for (const c of state.contracts.offered) used.add(c.id);
  for (const c of state.contracts.active) used.add(c.id);
  for (const c of state.contracts.done) used.add(c.id);
  for (const c of state.contracts.failed) used.add(c.id);
  const pool = CONTRACTS.filter((t) => !used.has(t.id));
  while (state.contracts.offered.length < MAX_OFFERED && pool.length > 0) {
    const pick = Math.floor(state.rng() * pool.length);
    const template = pool.splice(pick, 1)[0];
    state.contracts.offered.push({ ...template });
  }
}

/** Accept an offered contract: it pins to the HUD with its deadline. */
export function acceptContract(state, contractId) {
  const idx = state.contracts.offered.findIndex((c) => c.id === contractId);
  if (idx < 0) return { ok: false, text: "THAT CONTRACT IS NO LONGER ON THE BOARD." };
  if (state.contracts.active.length >= MAX_ACTIVE) {
    return { ok: false, text: "YOU ALREADY CARRY THREE CONTRACTS. DELIVER ONE FIRST." };
  }
  const template = state.contracts.offered.splice(idx, 1)[0];
  const active = { ...template, turnsLeft: template.deadline };
  state.contracts.active.push(active);
  refreshOffers(state);
  const dest = stationById(template.destination);
  return {
    ok: true,
    text: "CONTRACT ACCEPTED: DELIVER " + template.qty + " " + template.good +
      " TO " + (dest ? dest.name.toUpperCase() : template.destination) +
      " IN " + template.deadline + " TURNS FOR +" + template.payout + " CREDITS.",
  };
}

/** Decline (drop) an offered contract; a fresh one takes its place. */
export function declineContract(state, contractId) {
  const idx = state.contracts.offered.findIndex((c) => c.id === contractId);
  if (idx < 0) return { ok: false, text: "THAT CONTRACT IS NO LONGER ON THE BOARD." };
  state.contracts.offered.splice(idx, 1);
  refreshOffers(state);
  return { ok: true, text: "CONTRACT DECLINED. THE BOARD POSTS A NEW ONE." };
}

/** Tick every active contract one turn; expired ones fail. */
export function tickContracts(state, logLine) {
  const stillActive = [];
  for (const contract of state.contracts.active) {
    contract.turnsLeft -= 1;
    if (contract.turnsLeft > 0) {
      stillActive.push(contract);
      continue;
    }
    state.contracts.failed.push(contract);
    const dest = stationById(contract.destination);
    if (dest) {
      state.stationState[dest.id].lit = false;
      state.stationState[dest.id].darkForever = true;
    }
    logLine(
      "CONTRACT " + contract.id + " FAILED: " + contract.qty + " " + contract.good +
      " NEVER REACHED " + (dest ? dest.name.toUpperCase() : contract.destination) +
      ". THE STATION GOES DARK FOREVER.",
      "bad",
    );
  }
  state.contracts.active = stillActive;
}

/**
 * On docking, check every active contract whose destination is this
 * station: if the hold carries enough of the good, the delivery
 * completes — cargo is handed over, the payout lands, and a dark
 * station lights up. Returns the list of completed deliveries.
 */
export function deliverAtStation(state, logLine) {
  const completed = [];
  const stillActive = [];
  for (const contract of state.contracts.active) {
    if (contract.destination !== state.location) {
      stillActive.push(contract);
      continue;
    }
    if (state.cargo[contract.good] < contract.qty) {
      stillActive.push(contract);
      continue;
    }
    state.cargo[contract.good] -= contract.qty;
    state.credits += contract.payout;
    state.deliveries += 1;
    state.totalProfit += contract.payout;
    state.contracts.done.push({ ...contract, deliveredTurn: state.turn });
    const dest = stationById(contract.destination);
    // A station gone dark forever stays dark: the delivery and payout
    // still complete, but it never lights up again — and no log line
    // or banner may claim otherwise. wasDark therefore means "was
    // dark and actually re-lit".
    const darkForever = dest ? !!state.stationState[dest.id].darkForever : false;
    const wasDark = dest ? !state.stationState[dest.id].lit && !darkForever : false;
    if (dest && !darkForever) state.stationState[dest.id].lit = true;
    const line = "DELIVERED " + contract.qty + " " + contract.good + " TO " +
      (dest ? dest.name.toUpperCase() : contract.destination) +
      ". +" + contract.payout + " CREDITS" +
      (wasDark ? " — THE STATION LIGHTS UP AGAIN." : ".");
    logLine(line, "good");
    completed.push({ contract, wasDark, line });
  }
  state.contracts.active = stillActive;
  if (completed.length > 0) refreshOffers(state);
  return completed;
}

/** Good display name for a contract line. */
export function goodName(goodId) {
  const good = GOODS.find((g) => g.id === goodId);
  return good ? good.name : goodId;
}

/** How many units of the contract good the hold already carries. */
export function carriedFor(state, contract) {
  return state.cargo[contract.good] || 0;
}
