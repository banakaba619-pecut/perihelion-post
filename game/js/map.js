// map.js — the star map canvas for PERIHELION POST.
// Draws the six dimming systems, their planets, the eighteen
// stations (lit stations glow, dark stations sit grey with a
// countdown), the ship, the plotted route with its fuel label, and
// the slingshot arc with its free-speed label. All positions come
// from ship.js, so the drawing and the physics can never disagree.
import { SYSTEMS, STATIONS } from "./data.js";
import {
  WORLD_WIDTH, WORLD_HEIGHT, planetPosition, stationPosition,
  stationsWithPositions, flightPosition,
} from "./ship.js";
import { stationById } from "./save.js";

const PLANET_COLORS = {
  terran: "#6fc46f", ocean: "#4fa8e0", ice: "#bfe8ff", jungle: "#4fae5e",
  rocky: "#b09a7a", desert: "#e0b96a", barren: "#8a8a8a", frozen: "#d8ecff",
  "gas giant": "#d8a06a", volcanic: "#e06a4f", toxic: "#9ed84f", arctic: "#cfe8f5",
};

/** Fixed background stars, seeded by index so they never move. */
function backgroundStars() {
  const stars = [];
  let s = 1234567;
  for (let i = 0; i < 130; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const x = (s / 2147483648) * WORLD_WIDTH;
    s = (s * 1103515245 + 12345) % 2147483648;
    const y = (s / 2147483648) * WORLD_HEIGHT;
    s = (s * 1103515245 + 12345) % 2147483648;
    stars.push({ x, y, r: 0.5 + (s / 2147483648) * 1.3, a: 0.25 + (s / 2147483648) * 0.55 });
  }
  return stars;
}
const STARS = backgroundStars();

/** Draw the whole map for the current state. */
export function drawMap(canvas, state) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const scale = Math.min(w / WORLD_WIDTH, h / WORLD_HEIGHT);
  const ox = (w - WORLD_WIDTH * scale) / 2;
  const oy = (h - WORLD_HEIGHT * scale) / 2;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  drawBackground(ctx, state);
  drawSystems(ctx, state);
  drawPlanets(ctx, state);
  drawStations(ctx, state);
  drawRoutePreview(ctx, state);
  drawShip(ctx, state);
  ctx.restore();
}

/** Draw text with a dark halo so labels stay readable over stars. */
function haloText(ctx, text, x, y) {
  ctx.strokeStyle = "rgba(2, 6, 12, 0.9)";
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

function drawBackground(ctx, state) {
  for (const star of STARS) {
    ctx.globalAlpha = star.a;
    ctx.fillStyle = "#cfe6f5";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // The dimming sun at the map's heart: it shrinks as turns run out.
  const dim = 0.35 + 0.65 * (state.turnsLeft / 40);
  const cx = WORLD_WIDTH / 2;
  const cy = WORLD_HEIGHT / 2;
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 90 * dim + 20);
  glow.addColorStop(0, "rgba(255, 214, 130, 0.85)");
  glow.addColorStop(0.4, "rgba(255, 160, 80, 0.28)");
  glow.addColorStop(1, "rgba(255, 160, 80, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 90 * dim + 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd682";
  ctx.beginPath();
  ctx.arc(cx, cy, 13 * dim + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9db8cc";
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  haloText(ctx, "THE DIMMING SUN", cx, cy + 34);
}

function drawSystems(ctx, state) {
  ctx.textAlign = "center";
  for (const system of SYSTEMS) {
    const dim = 0.45 + 0.55 * (state.turnsLeft / 40);
    ctx.globalAlpha = dim;
    ctx.strokeStyle = "#2a6b8a";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(system.x, system.y, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffb35c";
    ctx.beginPath();
    ctx.arc(system.x, system.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd479";
    ctx.font = "bold 13px sans-serif";
    haloText(ctx, system.name.toUpperCase(), system.x, system.y - 104);
    ctx.globalAlpha = 1;
  }
}

function drawPlanets(ctx, state) {
  for (let si = 0; si < SYSTEMS.length; si++) {
    const system = SYSTEMS[si];
    for (let pi = 0; pi < system.planets.length; pi++) {
      const planet = system.planets[pi];
      const pos = planetPosition(si, pi);
      ctx.fillStyle = PLANET_COLORS[planet.type] || "#8a8a8a";
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, planet.station ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(207, 230, 245, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      // Station-less planets stay unnamed: their names would collide
      // with station labels at contact-sheet size.
    }
  }
}

function drawStations(ctx, state) {
  const labels = [];
  for (const { station, position } of stationsWithPositions()) {
    if (!position) continue;
    const info = state.stationState[station.id];
    const isHere = state.location === station.id;
    const isTarget = state.selected === station.id;
    const isDest = state.contracts.active.some((c) => c.destination === station.id);
    // Station ring: lit glows cyan-green, dark sits grey.
    ctx.beginPath();
    ctx.arc(position.x, position.y, isHere ? 16 : 13, 0, Math.PI * 2);
    if (info.lit) {
      ctx.strokeStyle = isHere ? "#7dff9e" : "#39c5e8";
      ctx.lineWidth = isHere ? 3 : 2;
      ctx.stroke();
      ctx.fillStyle = "rgba(57, 197, 232, 0.25)";
      ctx.fill();
    } else {
      ctx.strokeStyle = "#5a6a78";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (isTarget) {
      ctx.beginPath();
      ctx.arc(position.x, position.y, 21, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffd479";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (isDest) {
      ctx.beginPath();
      ctx.arc(position.x, position.y, 25, 0, Math.PI * 2);
      ctx.strokeStyle = "#ff9d5c";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Label anchor: the name is pushed radially outward from the
    // system star. The status line only appears where it matters —
    // docked, targeted, or a contract destination. Anywhere else the
    // ring and the grey name already say dark; the turn countdown
    // lives in the HUD, not on the map.
    const system = SYSTEMS[position.systemIndex];
    let dx = position.x - system.x;
    let dy = position.y - system.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= len;
    dy /= len;
    let status = null;
    if (isHere) status = "DOCKED";
    else if (isDest) status = info.lit ? "CONTRACT" : "DARK";
    else if (isTarget) status = info.lit ? "TARGET" : "DARK";
    labels.push({ station, position, info, dx, dy, status, dist: 30 });
  }
  drawStationLabels(ctx, labels);
}

/**
 * Collision pass over the station label boxes. A label that overlaps
 * an already-placed one is pushed further out along its radial
 * direction until it clears, with a thin leader line back to its
 * station. The sun label at the map centre counts as an obstacle so
 * no station label can sit on top of it.
 */
function drawStationLabels(ctx, labels) {
  const placed = [];
  // Obstacle: "THE DIMMING SUN" (bold 12px, centred at the map heart).
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  const sunW = ctx.measureText("THE DIMMING SUN").width;
  placed.push({
    x0: WORLD_WIDTH / 2 - sunW / 2 - 4, x1: WORLD_WIDTH / 2 + sunW / 2 + 4,
    y0: WORLD_HEIGHT / 2 + 34 - 12, y1: WORLD_HEIGHT / 2 + 34 + 4,
  });
  for (const label of labels) {
    const name = label.station.name.toUpperCase();
    ctx.font = "bold 11px sans-serif";
    const nameW = ctx.measureText(name).width;
    let statusW = 0;
    if (label.status) {
      ctx.font = "10px sans-serif";
      statusW = ctx.measureText(label.status).width;
    }
    const w = Math.max(nameW, statusW) + 6;
    let box = null;
    for (let push = 0; push <= 10; push++) {
      const dist = label.dist + push * 14;
      const ax = label.position.x + label.dx * dist;
      const ay = label.position.y + label.dy * dist;
      const candidate = {
        x0: ax - w / 2, x1: ax + w / 2,
        y0: ay - 12, y1: label.status ? ay + 20 : ay + 4,
        ax, ay, dist,
      };
      const hit = placed.some((p) =>
        candidate.x0 < p.x1 && candidate.x1 > p.x0 &&
        candidate.y0 < p.y1 && candidate.y1 > p.y0);
      if (!hit) { box = candidate; break; }
    }
    if (!box) {
      // No clear slot after 10 pushes: take the farthest slot anyway.
      const dist = label.dist + 10 * 14;
      const ax = label.position.x + label.dx * dist;
      const ay = label.position.y + label.dy * dist;
      box = {
        x0: ax - w / 2, x1: ax + w / 2,
        y0: ay - 12, y1: label.status ? ay + 20 : ay + 4,
        ax, ay, dist,
      };
    }
    placed.push(box);
    // Thin leader line when the label had to move away from its station.
    if (box.dist > label.dist) {
      ctx.strokeStyle = "rgba(207, 230, 245, 0.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(label.position.x + label.dx * 15, label.position.y + label.dy * 15);
      ctx.lineTo(box.ax, box.ay - (label.status ? 4 : 8));
      ctx.stroke();
    }
    ctx.textAlign = "center";
    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = label.info.lit ? "#eaf6ff" : "#8a97a3";
    haloText(ctx, name, box.ax, box.ay);
    if (label.status) {
      ctx.font = "10px sans-serif";
      ctx.fillStyle = label.info.lit ? "#7dff9e" : "#ff8a8a";
      haloText(ctx, label.status, box.ax, box.ay + 16);
    }
  }
}

function drawRoutePreview(ctx, state) {
  if (!state.selected || state.selected === state.location) return;
  const from = stationPosition(state.location);
  const to = stationPosition(state.selected);
  if (!from || !to) return;
  const dest = stationById(state.selected);
  ctx.strokeStyle = "#ffd479";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  ctx.fillStyle = "#ffd479";
  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  haloText(ctx, "ROUTE TO " + (dest ? dest.name.toUpperCase() : state.selected), midX, midY - 12);
}

function drawShip(ctx, state) {
  let pos;
  let angle = 0;
  if (state.ship.anim) {
    pos = flightPosition(state.ship.anim, state.ship.anim.t);
    const ahead = flightPosition(state.ship.anim, Math.min(1, state.ship.anim.t + 0.05));
    angle = Math.atan2(ahead.y - pos.y, ahead.x - pos.x);
    // Slingshot arc: draw the curve the ship is swinging on.
    if (state.ship.anim.via) {
      ctx.strokeStyle = "#7dff9e";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(state.ship.anim.from.x, state.ship.anim.from.y);
      ctx.quadraticCurveTo(state.ship.anim.via.x, state.ship.anim.via.y, state.ship.anim.to.x, state.ship.anim.to.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const sling = state.ship.anim.sling;
      if (sling) {
        ctx.fillStyle = "#7dff9e";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        haloText(
          ctx,
          "SLINGSHOT +" + sling.bonus + " SPEED - FUEL 0",
          state.ship.anim.via.x, state.ship.anim.via.y - 22,
        );
      }
    }
  } else {
    const docked = stationPosition(state.location);
    pos = docked ? { x: docked.x, y: docked.y } : { x: 140, y: 350 };
  }
  // Ship: a small cyan courier dart with a glow.
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(angle);
  ctx.fillStyle = "rgba(57, 197, 232, 0.35)";
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8fe3ff";
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-8, -7);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#8fe3ff";
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  haloText(ctx, "COURIER", pos.x, pos.y + 26);
}

/** Convert a canvas click into world coordinates. */
export function canvasToWorld(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const kx = canvas.width / rect.width;
  const ky = canvas.height / rect.height;
  const px = (clientX - rect.left) * kx;
  const py = (clientY - rect.top) * ky;
  const scale = Math.min(canvas.width / WORLD_WIDTH, canvas.height / WORLD_HEIGHT);
  const ox = (canvas.width - WORLD_WIDTH * scale) / 2;
  const oy = (canvas.height - WORLD_HEIGHT * scale) / 2;
  return { x: (px - ox) / scale, y: (py - oy) / scale };
}

/** Find the station nearest a world point, within 26 world units. */
export function stationAtPoint(state, world) {
  let best = null;
  let bestDist = 26;
  for (const station of STATIONS) {
    const pos = stationPosition(station.id);
    if (!pos) continue;
    const dx = pos.x - world.x;
    const dy = pos.y - world.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      best = station.id;
    }
  }
  return best;
}
