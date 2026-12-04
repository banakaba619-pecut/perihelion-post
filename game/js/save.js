// save.js — in-memory run state for PERIHELION POST.
// The run lives only in memory and the dossier. Every random draw
// comes from the seeded generator below.
import {
  GOODS, STATIONS, SYSTEMS, CONTRACTS, WIN_DELIVERIES, TURN_LIMIT,
  START_CREDITS, START_FUEL, FUEL_PRICE, HOLD_SIZE,
} from "./data.js";

/** Deterministic seeded generator (mulberry32). One stream per run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Station ids that start dark: they need a delivery to light up. */
export const DARK_AT_START = [
  "ASHMOOR_DEPOT", "SABLE_TERMINAL", "MARROW_POINT",
  "TALLOW_DEPOT", "BARROW_QUAY", "HOLLOWAY_DOCK",
];

/** Build a fresh run state for the given seed. */
export function createRunState(seed) {
  const rng = mulberry32(seed);
  const cargo = {};
  for (const good of GOODS) cargo[good.id] = 0;
  const stationState = {};
  for (const station of STATIONS) {
    stationState[station.id] = {
      lit: !DARK_AT_START.includes(station.id),
      darkForever: false,
    };
  }
  const state = {
    seed,
    rng,
    turn: 0,
    turnsLeft: TURN_LIMIT,
    credits: START_CREDITS,
    fuel: START_FUEL,
    fuelMax: 30,
    fuelPrice: FUEL_PRICE,
    holdSize: HOLD_SIZE,
    cargo,
    speed: 0,
    freeRoute: false,
    location: "PERIHELION_HUB",
    ship: { x: 0, y: 0, anim: null },
    stationState,
    economy: null, // filled by initEconomy in main.js
    contracts: { offered: [], active: [], done: [], failed: [] },
    log: [],
    logKinds: [],
    eventsFired: 0,
    banner: null,
    bannerBad: false,
    deliveries: 0,
    totalProfit: 0,
    stats: { slingshots: 0, routesFlown: 0, systemsVisited: ["KESTREL"], fuelSaved: 0 },
    selected: null,
    slingChoice: false,
    over: null,
    paused: false,
    muted: true,
    shotMode: false,
    flavourCursor: 0,
  };
  return state;
}

/** How many cargo units the hold currently carries. */
export function cargoUsed(state) {
  let n = 0;
  for (const good of GOODS) n += state.cargo[good.id];
  return n;
}

/** Free hold slots left. */
export function cargoFree(state) {
  return state.holdSize - cargoUsed(state);
}

/** Reset an existing state object back to a fresh run with the same seed. */
export function resetRunState(state) {
  const fresh = createRunState(state.seed);
  for (const key of Object.keys(fresh)) state[key] = fresh[key];
  return state;
}

/** Look a station record up by id. */
export function stationById(id) {
  return STATIONS.find((s) => s.id === id) || null;
}

/** Look a system record up by id. */
export function systemById(id) {
  return SYSTEMS.find((s) => s.id === id) || null;
}

/** All contract templates, in data order. */
export function allContractTemplates() {
  return CONTRACTS;
}

/** How many deliveries win the run. */
export function winTarget() {
  return WIN_DELIVERIES;
}
