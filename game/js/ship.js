// ship.js — positions, routes and slingshot physics for PERIHELION POST.
// The map is a fixed world, 960 by 640. Each system's planets orbit
// their star on fixed golden-angle slots, so every position is
// deterministic and the same seed always draws the same map.
// A slingshot is a free arc around a planet that lies near the route:
// it costs 0 fuel, takes 1 turn, and banks +speed that shaves fuel
// off the next route. The arc is a commitment — once the ship is
// swinging, it cannot brake mid-swing.
import { SYSTEMS, STATIONS } from "./data.js";
import { stationById } from "./save.js";

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 640;
const GOLDEN_ANGLE = 2.39996;

/** Position of a planet: fixed orbit slot around its system star. */
export function planetPosition(systemIndex, planetIndex) {
  const system = SYSTEMS[systemIndex];
  const angle = planetIndex * GOLDEN_ANGLE + systemIndex * 0.9;
  const radius = 36 + planetIndex * 11;
  return {
    x: system.x + Math.cos(angle) * radius,
    y: system.y + Math.sin(angle) * radius,
  };
}

/** Position of a station (its planet's position). */
export function stationPosition(stationId) {
  for (let si = 0; si < SYSTEMS.length; si++) {
    const system = SYSTEMS[si];
    for (let pi = 0; pi < system.planets.length; pi++) {
      if (system.planets[pi].station === stationId) {
        return { ...planetPosition(si, pi), systemIndex: si, planetIndex: pi };
      }
    }
  }
  return null;
}

/** Position of a planet by name (for slingshot labels). */
export function planetPositionByName(planetName) {
  for (let si = 0; si < SYSTEMS.length; si++) {
    const system = SYSTEMS[si];
    for (let pi = 0; pi < system.planets.length; pi++) {
      if (system.planets[pi].name === planetName) {
        return { ...planetPosition(si, pi), systemIndex: si, planetIndex: pi };
      }
    }
  }
  return null;
}

/** Deterministic slingshot speed bonus for a planet, +30 to +44. */
export function slingshotBonus(planetName) {
  let sum = 0;
  for (let i = 0; i < planetName.length; i++) sum += planetName.charCodeAt(i);
  return 30 + (sum % 15);
}

/** Straight-line distance between two world points. */
export function distance(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Find the best slingshot planet for a route: a planet whose centre
 * lies within 30 world units of the middle of the route segment
 * (never near the endpoints) on a route of at least 200 units.
 * About two in five routes offer one, so the free arc is a prize
 * to plan around, not a given. Returns null when none qualifies.
 */
export function findSlingshot(from, to) {
  if (distance(from, to) < 200) return null;
  let best = null;
  for (let si = 0; si < SYSTEMS.length; si++) {
    const system = SYSTEMS[si];
    for (let pi = 0; pi < system.planets.length; pi++) {
      const pos = planetPosition(si, pi);
      if (distance(pos, from) < 20 || distance(pos, to) < 20) continue;
      const seg = distanceToSegment(pos, from, to);
      if (seg.distance > 30) continue;
      if (seg.t < 0.25 || seg.t > 0.75) continue;
      if (best === null || seg.distance < best.distance) {
        best = {
          planet: system.planets[pi].name,
          system: system.name,
          position: pos,
          distance: seg.distance,
          bonus: slingshotBonus(system.planets[pi].name),
        };
      }
    }
  }
  return best;
}

function distanceToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { distance: distance(p, a), t: 0 };
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const clamped = Math.max(0, Math.min(1, t));
  return {
    distance: distance(p, { x: a.x + clamped * dx, y: a.y + clamped * dy }),
    t: clamped,
  };
}

/**
 * Price a route between two stations: fuel, turns, and whether a
 * slingshot is available. A banked speed bonus shaves 1 fuel off a
 * thrust route (never below 1); a slingshot route is always free.
 */
export function routeFor(state, fromStationId, toStationId) {
  const from = stationPosition(fromStationId);
  const to = stationPosition(toStationId);
  if (!from || !to) return null;
  const dist = distance(from, to);
  const fuel = Math.max(1, Math.round(dist / 170));
  const turns = dist > 520 ? 2 : 1;
  const sling = findSlingshot(from, to);
  const thrustFuel = state.freeRoute ? 0 : Math.max(state.speed > 0 ? 0 : 1, fuel - (state.speed > 0 ? 1 : 0));
  return {
    from: fromStationId,
    to: toStationId,
    distance: Math.round(dist),
    fuel: thrustFuel,
    rawFuel: fuel,
    turns,
    sling,
  };
}

/**
 * Begin a flight. Deducts fuel (0 for a slingshot), banks the speed
 * bonus, and sets the animation. The flight completes in main.js
 * when the animation ends. Returns false when the flight is illegal.
 */
export function startFlight(state, route, useSlingshot) {
  if (!route || route.from === route.to) return false;
  if (useSlingshot && !route.sling) return false;
  if (!useSlingshot && state.fuel < route.fuel) return false;
  const from = stationPosition(route.from);
  const to = stationPosition(route.to);
  if (!from || !to) return false;
  if (useSlingshot) {
    state.stats.slingshots += 1;
    state.stats.fuelSaved += route.rawFuel;
    state.speed = route.sling.bonus;
  } else {
    state.fuel -= route.fuel;
    if (state.speed > 0) state.speed = 0;
    if (state.freeRoute) state.freeRoute = false;
  }
  state.stats.routesFlown += 1;
  state.ship.anim = {
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
    via: useSlingshot ? { x: route.sling.position.x, y: route.sling.position.y } : null,
    sling: useSlingshot ? route.sling : null,
    t: 0,
    duration: useSlingshot ? 1100 : 800,
    route,
  };
  state.selected = null;
  state.slingChoice = false;
  return true;
}

/**
 * Ship position along a flight at progress t (0..1). A slingshot
 * flight curves around its planet on a quadratic arc; a thrust
 * flight is a straight line. The arc is a commitment: t only moves
 * forward, never back.
 */
export function flightPosition(anim, t) {
  if (!anim.via) {
    return {
      x: anim.from.x + (anim.to.x - anim.from.x) * t,
      y: anim.from.y + (anim.to.y - anim.from.y) * t,
    };
  }
  const u = 1 - t;
  return {
    x: u * u * anim.from.x + 2 * u * t * anim.via.x + t * t * anim.to.x,
    y: u * u * anim.from.y + 2 * u * t * anim.via.y + t * t * anim.to.y,
  };
}

/** Every station record with its world position attached. */
export function stationsWithPositions() {
  return STATIONS.map((station) => ({
    station,
    position: stationPosition(station.id),
  }));
}
