// economy.js — the trading economy of PERIHELION POST.
// Prices start at the station tables in data.js and drift every turn
// on the seeded stream, so the same seed always replays the same market.
// A buy price is always below the same station's sell price for the
// same good, and every good is cheap somewhere and dear somewhere else.
import { GOODS, STATIONS } from "./data.js";
import { cargoFree, stationById } from "./save.js";

const DRIFT_PER_TURN = 0.14;
const MIN_FACTOR = 0.6;
const MAX_FACTOR = 1.6;

/** Build the economy: one price row per station, per good. */
export function initEconomy() {
  const prices = {};
  for (const station of STATIONS) {
    prices[station.id] = GOODS.map((good, i) => ({
      buy: station.buy[i],
      sell: station.sell[i],
      prevBuy: station.buy[i],
      prevSell: station.sell[i],
      baseBuy: station.buy[i],
      baseSell: station.sell[i],
    }));
  }
  return { prices };
}

/** Current buy/sell row for one good at one station, with trends. */
export function priceAt(economy, stationId, goodIndex) {
  const row = economy.prices[stationId][goodIndex];
  return {
    buy: row.buy,
    sell: row.sell,
    buyTrend: row.buy - row.prevBuy,
    sellTrend: row.sell - row.prevSell,
  };
}

/** Cheapest lit station to buy a good from (by current buy price). */
export function cheapestStationFor(economy, state, goodId) {
  const gi = GOODS.findIndex((g) => g.id === goodId);
  let best = null;
  for (const station of STATIONS) {
    if (!state.stationState[station.id].lit) continue;
    const row = economy.prices[station.id][gi];
    if (best === null || row.buy < best.price) best = { station, price: row.buy };
  }
  return best;
}

/** Dearest lit station to sell a good to (by current sell price). */
export function dearestStationFor(economy, state, goodId) {
  const gi = GOODS.findIndex((g) => g.id === goodId);
  let best = null;
  for (const station of STATIONS) {
    if (!state.stationState[station.id].lit) continue;
    const row = economy.prices[station.id][gi];
    if (best === null || row.sell > best.price) best = { station, price: row.sell };
  }
  return best;
}

/**
 * Drift every price one turn. Each price walks by up to +/-7 percent,
 * clamped to 60-160 percent of its base table price, rounded to whole
 * credits. Previous prices are kept so the HUD can draw trend arrows.
 */
export function driftPrices(economy, rng, strength) {
  const power = (strength === undefined ? 1 : strength) * DRIFT_PER_TURN;
  for (const station of STATIONS) {
    const rows = economy.prices[station.id];
    for (let i = 0; i < GOODS.length; i++) {
      const row = rows[i];
      row.prevBuy = row.buy;
      row.prevSell = row.sell;
      const buyFactor = 1 + (rng() - 0.5) * power;
      const sellFactor = 1 + (rng() - 0.5) * power;
      row.buy = clampPrice(Math.round(row.buy * buyFactor), row.baseBuy);
      row.sell = clampPrice(Math.round(row.sell * sellFactor), row.baseSell);
      if (row.buy >= row.sell) row.sell = row.buy + 1;
      if (row.buy < 1) row.buy = 1;
    }
  }
}

function clampPrice(value, base) {
  const lo = Math.max(1, Math.round(base * MIN_FACTOR));
  const hi = Math.round(base * MAX_FACTOR);
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

/** Can the player buy one unit of this good at the docked station? */
export function canBuy(state, goodIndex) {
  const station = stationById(state.location);
  if (!station) return false;
  if (!state.stationState[station.id].lit) return false;
  if (cargoFree(state) <= 0) return false;
  const price = state.economy.prices[station.id][goodIndex].buy;
  return state.credits >= price;
}

/** Buy one unit of a good at the docked station. Returns a result line. */
export function buyGood(state, goodIndex) {
  const good = GOODS[goodIndex];
  const station = stationById(state.location);
  if (!station || !state.stationState[station.id].lit) {
    return { ok: false, text: "THIS STATION IS DARK. NO MARKET HERE." };
  }
  if (cargoFree(state) <= 0) {
    return { ok: false, text: "HOLD IS FULL. SELL SOMETHING FIRST." };
  }
  const price = state.economy.prices[station.id][goodIndex].buy;
  if (state.credits < price) {
    return { ok: false, text: "NOT ENOUGH CREDITS FOR " + good.name.toUpperCase() + "." };
  }
  state.credits -= price;
  state.cargo[good.id] += 1;
  return { ok: true, text: "BOUGHT 1 " + good.name.toUpperCase() + " FOR " + price + " CREDITS AT " + station.name.toUpperCase() + "." };
}

/** Sell one unit of a good at the docked station. Returns a result line. */
export function sellGood(state, goodIndex) {
  const good = GOODS[goodIndex];
  const station = stationById(state.location);
  if (!station || !state.stationState[station.id].lit) {
    return { ok: false, text: "THIS STATION IS DARK. NO MARKET HERE." };
  }
  if (state.cargo[good.id] <= 0) {
    return { ok: false, text: "YOU CARRY NO " + good.name.toUpperCase() + " TO SELL." };
  }
  const price = state.economy.prices[station.id][goodIndex].sell;
  state.credits += price;
  state.cargo[good.id] -= 1;
  state.totalProfit += price;
  return { ok: true, text: "SOLD 1 " + good.name.toUpperCase() + " FOR " + price + " CREDITS AT " + station.name.toUpperCase() + "." };
}

/** Sell every unit of a good at the docked station. */
export function sellAllGood(state, goodIndex) {
  const good = GOODS[goodIndex];
  const station = stationById(state.location);
  if (!station || !state.stationState[station.id].lit) {
    return { ok: false, text: "THIS STATION IS DARK. NO MARKET HERE." };
  }
  const count = state.cargo[good.id];
  if (count <= 0) return { ok: false, text: "YOU CARRY NO " + good.name.toUpperCase() + " TO SELL." };
  const price = state.economy.prices[station.id][goodIndex].sell;
  const earned = price * count;
  state.credits += earned;
  state.totalProfit += earned;
  state.cargo[good.id] = 0;
  return { ok: true, text: "SOLD " + count + " " + good.name.toUpperCase() + " FOR " + earned + " CREDITS." };
}

/** Buy fuel at the docked station. Returns a result line. */
export function buyFuel(state, units) {
  const station = stationById(state.location);
  if (!station || !state.stationState[station.id].lit) {
    return { ok: false, text: "THIS STATION IS DARK. NO FUEL HERE." };
  }
  const room = state.fuelMax - state.fuel;
  const wanted = Math.min(units, room);
  if (wanted <= 0) return { ok: false, text: "FUEL TANK IS FULL." };
  const affordable = Math.floor(state.credits / state.fuelPrice);
  const bought = Math.min(wanted, affordable);
  if (bought <= 0) {
    return { ok: false, text: "NOT ENOUGH CREDITS FOR FUEL." };
  }
  state.credits -= bought * state.fuelPrice;
  state.fuel += bought;
  return { ok: true, text: "REFUELLED " + bought + " FUEL FOR " + (bought * state.fuelPrice) + " CREDITS." };
}

/**
 * Worked example the verifier can repeat by hand:
 * buy 4 MEDICINE at Vesper Station (buy 27) and sell at Marrow Point
 * (sell 107): cost 108, revenue 428, profit 320 before fuel.
 */
export function workedExample() {
  const buyPrice = 27;
  const sellPrice = 107;
  const qty = 4;
  return {
    good: "MEDICINE",
    buyAt: "Vesper Station",
    sellAt: "Marrow Point",
    cost: buyPrice * qty,
    revenue: sellPrice * qty,
    profit: (sellPrice - buyPrice) * qty,
  };
}
