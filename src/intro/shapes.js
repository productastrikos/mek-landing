import * as THREE from 'three';
import { ACCENT } from '../brand.js';

// Procedural structures for the intro. Each shape is described as wireframe edges
// (plus a few surfaces and point clusters) and baked into a fixed number of particles,
// so the same particle pool can morph from one structure into the next. Small moving
// models (ships, trains, trucks, aircraft…) are built the same way at their own origin.

export const POOL = 16000; // particles that morph through every dashboard scene
export const GLOBE_N = 9000;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Colors in linear RGB (what the shaders and bloom work in), scaled by an intensity.
const lin = (hex, k = 1) => {
  const c = new THREE.Color(hex);
  return [c.r * k, c.g * k, c.b * k];
};

export const PAL = {
  steel: lin('#9AA6BC', 0.85),
  steelHi: lin('#C9D3E6', 1.0),
  steelDim: lin('#6B7890', 0.55),
  navy: lin('#2A5AA8', 0.55),
  cyan: lin('#00D8FF', 1.0),
  cyanDim: lin('#00D8FF', 0.4),
  blue: lin('#2F6BFF', 1.0),
  accent: lin(ACCENT, 1.1),
  accentDim: lin(ACCENT, 0.42),
  amber: lin('#FFB020', 0.9),
  green: lin('#1FE3A0', 1.0),
  greenDim: lin('#1FE3A0', 0.3),
  ice: lin('#A8ECFF', 1.0),
  iceMid: lin('#A8ECFF', 0.55),
  iceDim: lin('#A8ECFF', 0.35),
  white: lin('#E8F4FF', 1.1),
  water: lin('#1A4FB0', 0.45),
};

const ball = (r, rad) => {
  for (;;) {
    const x = r() * 2 - 1, y = r() * 2 - 1, z = r() * 2 - 1;
    if (x * x + y * y + z * z <= 1) return [x * rad, y * rad, z * rad];
  }
};

// Spread `n` samples evenly over items by weight, so particles sit at a uniform
// spacing along every edge rather than clumping.
function stratified(items, weight, n, r, emit) {
  if (n <= 0 || !items.length) return;
  const cum = [];
  let total = 0;
  for (const it of items) cum.push((total += weight(it)));
  for (let k = 0; k < n; k++) {
    const u = ((k + r()) / n) * total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < u) lo = mid + 1;
      else hi = mid;
    }
    const start = lo ? cum[lo - 1] : 0;
    emit(items[lo], (u - start) / (cum[lo] - start || 1));
  }
}

const add3 = (p, o) => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];

export class Builder {
  constructor(seed) {
    this.r = rng(seed);
    this.segs = [];
    this.quads = [];
    this.spots = [];
    this.off = [0, 0, 0];
  }

  // Draw `fn` with everything shifted by (dx, dy, dz).
  at(dx, dy, dz, fn) {
    const prev = this.off;
    this.off = [prev[0] + dx, prev[1] + dy, prev[2] + dz];
    fn(this);
    this.off = prev;
    return this;
  }

  line(a, b, c, w = 1, wire = true) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (len > 1e-4) this.segs.push({ a: add3(a, this.off), b: add3(b, this.off), c, w, wire, len });
    return this;
  }

  path(pts, c, w = 1, wire = true, closed = false) {
    for (let i = 0; i < pts.length - 1; i++) this.line(pts[i], pts[i + 1], c, w, wire);
    if (closed) this.line(pts[pts.length - 1], pts[0], c, w, wire);
    return this;
  }

  // Axis-aligned box: (x, z) is the footprint centre, y the base.
  box(x, y, z, sx, sy, sz, c, w = 1, wire = true) {
    const hx = sx / 2, hz = sz / 2;
    const lo = [[x - hx, y, z - hz], [x + hx, y, z - hz], [x + hx, y, z + hz], [x - hx, y, z + hz]];
    const hi = lo.map((p) => [p[0], y + sy, p[2]]);
    for (let i = 0; i < 4; i++) {
      this.line(lo[i], lo[(i + 1) % 4], c, w, wire);
      this.line(hi[i], hi[(i + 1) % 4], c, w, wire);
      this.line(lo[i], hi[i], c, w, wire);
    }
    return this;
  }

  rect(x, y, z, sx, sz, c, w = 1, wire = true) {
    const hx = sx / 2, hz = sz / 2;
    return this.path([[x - hx, y, z - hz], [x + hx, y, z - hz], [x + hx, y, z + hz], [x - hx, y, z + hz]], c, w, wire, true);
  }

  ring(cx, y, cz, rad, n, c, w = 1, wire = true, phase = 0) {
    return this.ellipse(cx, y, cz, rad, rad, n, c, w, wire, phase, phase + Math.PI * 2);
  }

  // Ellipse (or an arc of one) in the XZ plane.
  ellipse(cx, y, cz, rx, rz, n, c, w = 1, wire = true, a0 = 0, a1 = Math.PI * 2) {
    const closed = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6;
    const pts = [];
    for (let i = 0; i < (closed ? n : n + 1); i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]);
    }
    return this.path(pts, c, w, wire, closed);
  }

  // Vertical cylinder: rings at the base, top and any `mid` heights, plus uprights.
  cyl(cx, y, cz, r, h, c, w = 1, { n = 18, verts = 6, mid = [], wire = true } = {}) {
    for (const yy of [0, ...mid, h]) this.ring(cx, y + yy, cz, r, n, c, w, wire);
    for (let k = 0; k < verts; k++) {
      const a = (k / verts) * Math.PI * 2;
      const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
      this.line([px, y, pz], [px, y + h, pz], c, w * 0.7, wire);
    }
    return this;
  }

  // Surface patch: origin + u + v, sampled as a light haze of particles.
  quad(o, u, v, c, w = 1) {
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    this.quads.push({ o: add3(o, this.off), u, v, c, w, area });
    return this;
  }

  // A tight cluster of exactly n particles (LEDs, sensor nodes).
  spot(p, c, n, rad = 0.03) {
    this.spots.push({ p: add3(p, this.off), c, n, rad });
    return this;
  }

  bake(count, edgeShare = 0.82, sparkle = 0.02) {
    const r = this.r;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    let i = 0;
    const put = (x, y, z, c) => {
      const j = i * 3, k = 0.82 + r() * 0.36;
      const cc = r() < sparkle ? PAL.cyan : c;
      pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
      col[j] = cc[0] * k; col[j + 1] = cc[1] * k; col[j + 2] = cc[2] * k;
      i++;
    };
    for (const s of this.spots) {
      for (let n = 0; n < s.n && i < count; n++) {
        const [dx, dy, dz] = ball(r, s.rad);
        put(s.p[0] + dx, s.p[1] + dy, s.p[2] + dz, s.c);
      }
    }
    const rest = count - i;
    const nq = this.quads.length ? Math.round(rest * (1 - edgeShare)) : 0;
    const jit = 0.012;
    stratified(this.segs, (s) => s.len * s.w, rest - nq, r, (s, f) => {
      put(
        s.a[0] + (s.b[0] - s.a[0]) * f + (r() - 0.5) * jit,
        s.a[1] + (s.b[1] - s.a[1]) * f + (r() - 0.5) * jit,
        s.a[2] + (s.b[2] - s.a[2]) * f + (r() - 0.5) * jit,
        s.c,
      );
    });
    stratified(this.quads, (q) => q.area * q.w, nq, r, (q, f) => {
      const g = r();
      put(q.o[0] + q.u[0] * f + q.v[0] * g, q.o[1] + q.u[1] * f + q.v[1] * g, q.o[2] + q.u[2] * f + q.v[2] * g, q.c);
    });
    while (i < count) put(pos[(i - 1) * 3] || 0, pos[(i - 1) * 3 + 1] || 0, pos[(i - 1) * 3 + 2] || 0, PAL.steelDim);
    return { pos, col, lines: this.lineBuffers() };
  }

  lineBuffers() {
    const wires = this.segs.filter((s) => s.wire);
    const pos = new Float32Array(wires.length * 6);
    const col = new Float32Array(wires.length * 6);
    wires.forEach((s, i) => {
      pos.set(s.a, i * 6);
      pos.set(s.b, i * 6 + 3);
      col.set(s.c, i * 6);
      col.set(s.c, i * 6 + 3);
    });
    return { pos, col };
  }
}

// ---------------------------------------------------------------- spark & grid

export function sparkShape() {
  const r = rng(3);
  const pos = new Float32Array(POOL * 3), col = new Float32Array(POOL * 3);
  for (let i = 0; i < POOL; i++) {
    const [x, y, z] = ball(r, 0.25);
    pos.set([x, 1.2 + y, z], i * 3);
    col.set(r() < 0.5 ? PAL.accent : PAL.cyan, i * 3);
  }
  return { pos, col };
}

export function gridShape() {
  const b = new Builder(11);
  const R = 14;
  for (let k = -R; k <= R; k++) {
    const h = Math.sqrt(R * R - k * k);
    if (h < 0.5) continue;
    const major = k % 4 === 0;
    const c = major ? PAL.cyanDim : PAL.navy;
    b.line([-h, 0.02, k], [h, 0.02, k], c, major ? 1.4 : 1, false);
    b.line([k, 0.02, -h], [k, 0.02, h], c, major ? 1.4 : 1, false);
  }
  return b.bake(POOL, 1, 0.03);
}

// ================================================================ shared small models
// All built facing +z (the scene turns them to face their direction of travel).

function tree(b, x, z, s = 1) {
  b.line([x, 0, z], [x, 0.55 * s, z], PAL.steelDim, 0.4);
  b.ring(x, 0.75 * s, z, 0.36 * s, 10, PAL.greenDim, 0.5);
  b.ring(x, 1.0 * s, z, 0.22 * s, 8, PAL.greenDim, 0.4);
  b.spot([x, 0.85 * s, z], PAL.greenDim, 6, 0.2 * s);
}

// Articulated / box truck, 3.6 long, cab at +z.
export function truckModel(b, reefer = false) {
  const body = reefer ? PAL.ice : PAL.steel;
  b.box(0, 0.14, -0.45, 0.84, 1.05, 2.7, body, 0.9);
  b.box(0, 0.06, 1.33, 0.8, 0.92, 0.72, PAL.steelHi, 0.9);
  b.line([-0.4, 0.62, 1.69], [0.4, 0.62, 1.69], PAL.steelDim, 0.4);
  if (reefer) b.box(0, 0.5, 0.96, 0.62, 0.46, 0.1, PAL.ice, 0.5);
  for (const s of [-1, 1]) {
    b.spot([0.28 * s, 0.32, 1.7], PAL.white, 6, 0.04);
    b.spot([0.36 * s, 0.32, -1.81], PAL.accent, 5, 0.035);
  }
}

// A bulk carrier, ~9.3 long: hull, aft bridge, hatch covers, nav lights.
export function vesselModel(b) {
  const y0 = -0.2, y1 = 1.1;
  const deck = [[-1.35, y1, -4.6], [1.35, y1, -4.6], [1.35, y1, 2.8], [0, y1, 4.7], [-1.35, y1, 2.8]];
  const keel = deck.map(([x, , z]) => [x * 0.82, y0, z > 4 ? z - 0.7 : z]);
  b.path(deck, PAL.steelHi, 1.2, true, true);
  b.path(keel, PAL.steel, 0.8, true, true);
  deck.forEach((p, i) => b.line(p, keel[i], PAL.steel, 0.8));
  b.box(0, y1, -3.75, 2.3, 2.2, 1.2, PAL.steel, 1);
  b.box(0, y1 + 2.2, -3.75, 2.9, 0.4, 1.4, PAL.steelHi, 0.8);
  b.line([0, y1 + 2.6, -3.95], [0, y1 + 3.5, -3.95], PAL.steelHi, 0.5);
  b.spot([0, y1 + 3.5, -3.95], PAL.accent, 8, 0.05);
  for (const z of [-2.4, -0.95, 0.5, 1.95]) b.box(0, y1, z, 1.9, 0.32, 1.1, PAL.steelHi, 0.6);
  for (const z of [-1.7, -0.2, 1.25]) b.line([0, y1, z], [0, y1 + 1.4, z], PAL.steelDim, 0.5);
  b.spot([-1.38, y1 + 0.15, 2.9], PAL.accent, 6, 0.05);
  b.spot([1.38, y1 + 0.15, 2.9], PAL.green, 6, 0.05);
}

// Freight train, front at the origin trailing along -z: loco + six ore wagons.
export function trainModel(b) {
  b.box(0, 0.15, -1.2, 0.9, 1.1, 2.4, PAL.steelHi, 1);
  b.box(0, 1.25, -1.7, 0.6, 0.25, 1.2, PAL.steel, 0.6);
  b.spot([0, 0.95, 0.02], PAL.white, 10, 0.06);
  for (let k = 0; k < 6; k++) {
    const zc = -3.4 - k * 2.0;
    b.box(0, 0.2, zc, 0.85, 0.75, 1.8, PAL.steel, 0.8);
    b.quad([-0.36, 0.9, zc - 0.82], [0.72, 0, 0], [0, 0, 1.64], PAL.accentDim, 0.6);
  }
}

// Elevated metro: four cars, front at the origin trailing along -z.
export function metroModel(b) {
  for (let k = 0; k < 4; k++) {
    const z0 = -k * 1.75;
    b.box(0, 0, z0 - 0.8, 0.62, 0.62, 1.6, PAL.steelHi, 0.9);
    b.line([-0.31, 0.38, z0 - 1.5], [-0.31, 0.38, z0 - 0.1], PAL.cyan, 0.5);
    b.line([0.31, 0.38, z0 - 1.5], [0.31, 0.38, z0 - 0.1], PAL.cyan, 0.5);
  }
  b.spot([0, 0.3, 0.02], PAL.white, 8, 0.05);
}

// Forklift carrying a pallet, forks at +z.
export function forkliftModel(b) {
  b.box(0, 0.08, -0.25, 0.62, 0.55, 0.9, PAL.amber, 0.9);
  b.box(0, 0.63, -0.45, 0.56, 0.6, 0.5, PAL.steelDim, 0.5);
  for (const s of [-0.22, 0.22]) {
    b.line([s, 0.05, 0.25], [s, 1.7, 0.25], PAL.steelHi, 0.7);
    b.line([s, 0.12, 0.25], [s, 0.12, 1.05], PAL.steelHi, 0.6);
  }
  b.box(0, 0.16, 0.65, 0.8, 0.72, 0.8, PAL.ice, 0.6);
  b.spot([0, 1.25, -0.5], PAL.amber, 6, 0.05);
}

// ================================================================ 01 · Smart City Liveability Index

export const CITY = (() => {
  const rx = [-12, -8, -4, 0, 4, 8, 12];
  const rz = [-8, -4, 0, 4];
  const r = rng(47);
  const towers = [[6, -6, 8.4], [-6, -6, 7.2], [10, -2, 6.0]];
  const park = (x, z) => x > -4 && x < 4 && z > -4 && z < 0;
  const buildings = [];
  for (let i = 0; i < rx.length - 1; i++) {
    for (let j = 0; j < rz.length - 1; j++) {
      const cx = rx[i] + 2, cz = rz[j] + 2;
      if (park(cx, cz)) continue;
      const tw = towers.find(([tx, tz]) => tx === cx && tz === cz);
      if (tw) {
        buildings.push({ x: cx, z: cz, w: 1.7, d: 1.7, h: tw[2], tower: true });
        continue;
      }
      for (const ox of [-0.78, 0.78]) {
        for (const oz of [-0.78, 0.78]) {
          const x = cx + ox, z = cz + oz;
          const peak = 1.0 + 4.4 * Math.exp(-(x * x * 0.45 + (z + 3) * (z + 3)) / 34);
          buildings.push({ x, z, w: 1.0 + r() * 0.35, d: 1.0 + r() * 0.35, h: Math.max(0.7, peak * (0.5 + 0.7 * r())) });
        }
      }
    }
  }
  return {
    rx, rz, buildings,
    river: (x) => 6.0 + 0.45 * Math.sin(x * 0.33 + 0.6),
    metroY: 1.7,
    // ward score pillars at street intersections: [x, z, score 0–1]
    pillars: [[-8, -4, 0.86], [-4, -8, 0.62], [4, -8, 0.74], [8, -4, 0.91], [-8, 4, 0.55], [0, 4, 0.81], [8, 4, 0.38], [0, -8, 0.7]],
  };
})();

export function cityShape() {
  const b = new Builder(41);
  const { rx, rz, river, metroY } = CITY;
  const zN = -9.4, zS = 4.9, xW = -13.4, xE = 13.4;

  // streets with centre dashes
  for (const x of rx) {
    for (const s of [-0.32, 0.32]) b.line([x + s, 0.02, zN], [x + s, 0.02, zS], PAL.steelDim, 0.35, false);
    for (let z = zN; z < zS - 0.4; z += 0.9) b.line([x, 0.02, z], [x, 0.02, z + 0.4], PAL.cyanDim, 0.3, false);
  }
  for (const z of rz) {
    for (const s of [-0.32, 0.32]) b.line([xW, 0.02, z + s], [xE, 0.02, z + s], PAL.steelDim, 0.35, false);
    for (let x = xW; x < xE - 0.4; x += 0.9) b.line([x, 0.02, z], [x + 0.4, 0.02, z], PAL.cyanDim, 0.3, false);
  }

  // buildings and landmark towers
  for (const bd of CITY.buildings) {
    const { x, z, w, d, h } = bd;
    if (bd.tower) {
      const h1 = h * 0.62, h2 = h * 0.3;
      b.box(x, 0, z, w, h1, d, PAL.steelHi, 1.1);
      b.box(x, h1, z, w * 0.68, h2, d * 0.68, PAL.steelHi, 1);
      for (let y = 0.7; y < h1; y += 0.7) b.rect(x, y, z, w, d, PAL.steelDim, 0.4, false);
      for (let y = h1 + 0.6; y < h1 + h2; y += 0.6) b.rect(x, y, z, w * 0.68, d * 0.68, PAL.steelDim, 0.4, false);
      b.line([x, h1 + h2, z], [x, h + 1.0, z], PAL.steelHi, 0.6);
      b.spot([x, h + 1.0, z], PAL.accent, 10, 0.05);
      b.quad([x - w / 2, 0, z + d / 2], [w, 0, 0], [0, h1, 0], PAL.cyanDim, 0.35);
    } else {
      b.box(x, 0, z, w, h, d, PAL.steel, 0.8);
      for (let y = 0.75; y < h - 0.2; y += 0.75) b.rect(x, y, z, w, d, PAL.steelDim, 0.3, false);
      b.quad([x - w / 2, 0, z + d / 2], [w, 0, 0], [0, h, 0], PAL.cyanDim, 0.22);
    }
  }

  // central park: lawn, pond, paths and trees
  b.rect(0, 0.02, -2, 7.2, 3.2, PAL.greenDim, 0.8, false);
  b.ellipse(1.3, 0.02, -2.2, 1.15, 0.6, 28, PAL.water, 1.2, false);
  b.quad([0.3, 0.0, -2.6], [2, 0, 0], [0, 0, 0.8], PAL.water, 0.5);
  const walk = [];
  for (let x = -3.6; x <= 3.61; x += 0.4) walk.push([x, 0.02, -2 + 0.9 * Math.sin(x * 0.9)]);
  b.path(walk, PAL.cyanDim, 0.6, false);
  for (const [x, z] of [[-3, -3], [-2, -1], [-1.2, -3.2], [-3.1, -1.1], [2.9, -0.9], [3.1, -3.1], [-0.3, -0.8], [0.1, -3.3], [-2.2, -2.3]]) tree(b, x, z);

  // river with banks, flow lines and two bridges
  const north = [], south = [];
  for (let x = -14; x <= 14.01; x += 0.5) {
    north.push([x, 0.02, river(x) - 0.75]);
    south.push([x, 0.02, river(x) + 0.75]);
  }
  b.path(north, PAL.cyanDim, 0.9, false);
  b.path(south, PAL.cyanDim, 0.9, false);
  for (const off of [-0.35, 0, 0.35]) {
    const pts = [];
    for (let x = -14; x <= 14.01; x += 0.5) pts.push([x, -0.05, river(x) + off]);
    b.path(pts, PAL.water, 0.5, false);
  }
  b.quad([-14, -0.08, 5.3], [28, 0, 0], [0, 0, 1.4], PAL.water, 0.6);
  for (const x of [-4, 4]) {
    const z0 = river(x) - 1.2, z1 = river(x) + 1.2;
    for (const s of [-0.35, 0.35]) {
      const arch = [];
      for (let k = 0; k <= 8; k++) {
        const z = z0 + ((z1 - z0) * k) / 8;
        arch.push([x + s, 0.3 + 0.35 * Math.sin((Math.PI * k) / 8), z]);
      }
      b.path(arch, PAL.steelHi, 0.8);
      b.line([x + s, 0.3, z0], [x + s, 0.3, z1], PAL.steel, 0.6);
    }
  }
  for (let x = -13; x <= 13; x += 2.2) {
    b.line([x, 0, 7.6], [x, 0.9, 7.6], PAL.steelDim, 0.4);
    b.spot([x, 0.95, 7.6], PAL.white, 4, 0.04);
  }

  // elevated metro line over the z = 0 avenue, with a station
  for (const s of [-0.18, 0.18]) b.line([-13.6, metroY, s], [13.6, metroY, s], PAL.steelHi, 0.9);
  b.line([-13.6, metroY - 0.25, 0], [13.6, metroY - 0.25, 0], PAL.steelDim, 0.5);
  for (let x = -13; x <= 13.01; x += 2) b.line([x, 0, 0], [x, metroY - 0.25, 0], PAL.steel, 0.6);
  b.box(-6, metroY - 0.3, 0, 2.6, 0.5, 1.2, PAL.steelHi, 0.8);
  b.path([[-7.3, metroY + 0.9, -0.6], [-4.7, metroY + 0.9, -0.6], [-4.7, metroY + 0.9, 0.6], [-7.3, metroY + 0.9, 0.6]], PAL.steel, 0.6, true, true);
  return b.bake(POOL, 0.86);
}

// ================================================================ 02 · Port Management System

export const PORT = {
  cranes: [-11, -7, -3],
  live: -7, // this crane's trolley is animated
  shipZ: -5.1,
  inbound: [[27, -17], [18, -12.5], [12.5, -7.2], [9.6, -5.3], [7.4, -5.1]],
  pileX: 8.6,
  piles: [2.7, 4.7, 6.7],
  conveyor: [[12.4, 1.2, 1.6], [4.6, 1.2, 1.6], [4.6, 1.2, 0.2], [8.5, 1.2, 0.2]],
  rail: 9.4,
};

function crane(b, cx, live) {
  const S = PAL.steel, SD = PAL.steelDim;
  const hx = 1.3, zs = -0.5, zl = 2.5, yT = 6.2;
  for (const sx of [-hx, hx]) {
    b.line([cx + sx, 0, zs], [cx + sx, yT, zs], S, 1.8);
    b.line([cx + sx, 0, zl], [cx + sx, yT, zl], S, 1.8);
    b.line([cx + sx, yT, zs], [cx + sx, yT, zl], S, 1.2);
    b.line([cx + sx, 2.4, zs], [cx + sx, 2.4, zl], SD, 0.8);
    b.line([cx + sx, 2.4, zs], [cx + sx, yT, zl], SD, 0.5);
  }
  b.line([cx - hx, yT, zs], [cx + hx, yT, zs], S, 1.2);
  b.line([cx - hx, yT, zl], [cx + hx, yT, zl], S, 1.2);

  const z0 = 4.6, z1 = -9.6, yb = 6.9, yt = 7.5, bx = 0.55;
  for (const sx of [-bx, bx]) {
    b.line([cx + sx, yb, z0], [cx + sx, yb, z1], S, 1.4);
    b.line([cx + sx, yt, z0], [cx + sx, yt, z1], S, 1.0);
    for (let z = z0; z > z1 + 0.5; z -= 1.0) b.line([cx + sx, yb, z], [cx + sx, yt, z - 1.0], SD, 0.4);
  }
  b.line([cx - bx, yb, z1], [cx + bx, yb, z1], S);
  b.line([cx - bx, yt, z1], [cx + bx, yt, z1], S);

  const ya = 10.6, za = 1.0;
  for (const s of [-1, 1]) {
    const ap = [cx + s * bx, ya, za];
    b.line([cx + s * hx, yT, zs], ap, S, 1.2);
    b.line([cx + s * hx, yT, zl], ap, S, 1.2);
    b.line(ap, [cx + s * bx, yt, -5.5], SD, 0.5);
    b.line(ap, [cx + s * bx, yt, z1], SD, 0.5);
    b.line(ap, [cx + s * bx, yt, z0], SD, 0.5);
  }
  b.line([cx - bx, ya, za], [cx + bx, ya, za], S);
  b.box(cx, yt, 3.5, 1.6, 1.0, 1.6, S, 1);
  b.spot([cx, ya + 0.1, za], PAL.accent, 8, 0.05);
  if (live) return;
  const tz = -5.6;
  b.box(cx, yb - 0.45, tz, 1.3, 0.45, 1.0, PAL.steelHi, 1);
  b.line([cx - 0.3, yb - 0.45, tz], [cx - 0.3, 3.2, tz], SD, 0.5);
  b.line([cx + 0.3, yb - 0.45, tz], [cx + 0.3, 3.2, tz], SD, 0.5);
  b.box(cx, 2.2, tz, 2.4, 1.0, 0.9, PAL.blue, 1.2);
}

function berthedShip(b, dx) {
  const y0 = -0.2, y1 = 1.3, zA = -6.8, zB = -3.4, xs = -12.5 + dx, xe = 1.2 + dx, xb = 3.4 + dx, zm = (zA + zB) / 2;
  const deck = [[xs, y1, zA], [xe, y1, zA], [xb, y1, zm], [xe, y1, zB], [xs, y1, zB]];
  const keel = deck.map(([x, , z]) => [x > xe ? x - 0.6 : x, y0, z < zm ? z + 0.25 : z > zm ? z - 0.25 : z]);
  b.path(deck, PAL.steelHi, 1.2, true, true);
  b.path(keel, PAL.steel, 0.8, true, true);
  deck.forEach((p, i) => b.line(p, keel[i], PAL.steel, 0.8));
  b.quad([xs, y0 + 0.05, zB], [xe - xs, 0, 0], [0, y1 - y0 - 0.1, 0], PAL.steelDim, 0.6);
  b.box(xs + 1.3, y1, zm, 1.6, 3.2, 2.6, PAL.steel, 1);
  b.box(xs + 1.3, y1 + 3.2, zm, 2.2, 0.5, 3.2, PAL.steelHi, 0.8);
  const r = b.r;
  for (let x = xs + 3.2; x < xe - 1; x += 2.55) {
    for (let z = zA + 0.5; z < zB - 0.4; z += 0.95) {
      const tiers = 1 + Math.floor(r() * 3);
      for (let k = 0; k < tiers; k++) {
        const c = r() < 0.12 ? PAL.accent : r() < 0.25 ? PAL.blue : PAL.steel;
        b.box(x, y1 + k * 0.9, z, 2.4, 0.9, 0.9, c, 0.55);
      }
    }
  }
}

function containerYard(b) {
  const r = b.r;
  for (let x = -12.5; x < 2.5; x += 2.6) {
    for (let z = 4.2; z <= 7.6; z += 1.0) {
      const tiers = 1 + Math.floor(r() * 3);
      for (let k = 0; k < tiers; k++) {
        const c = r() < 0.1 ? PAL.accent : r() < 0.2 ? PAL.blue : PAL.steelDim;
        b.box(x, k * 0.9, z, 2.4, 0.9, 0.9, c, 0.45);
      }
    }
  }
  const gx = -5.4, za = 3.5, zb = 8.2, h = 3.6;
  for (const dx of [-0.9, 0.9]) {
    b.line([gx + dx, 0, za], [gx + dx, h, za], PAL.steel, 1.2);
    b.line([gx + dx, 0, zb], [gx + dx, h, zb], PAL.steel, 1.2);
    b.line([gx + dx, h, za], [gx + dx, h, zb], PAL.steel, 1);
  }
  b.line([gx - 0.9, h, za], [gx + 0.9, h, za], PAL.steel);
  b.line([gx - 0.9, h, zb], [gx + 0.9, h, zb], PAL.steel);
}

function stockpile(b, cx, cz, L, W, H, c) {
  const x0 = cx - L / 2, x1 = cx + L / 2, z0 = cz - W / 2, z1 = cz + W / 2, r0 = x0 + H * 0.9, r1 = x1 - H * 0.9;
  b.rect(cx, 0.02, cz, L, W, c, 0.6);
  b.line([r0, H, cz], [r1, H, cz], c, 1);
  for (const [bx, rx] of [[x0, r0], [x1, r1]]) {
    b.line([bx, 0, z0], [rx, H, cz], c, 0.6);
    b.line([bx, 0, z1], [rx, H, cz], c, 0.6);
  }
  for (let x = r0; x <= r1 + 1e-3; x += 0.4) {
    b.line([x, 0, z0], [x, H, cz], c, 0.4, true);
    b.line([x, 0, z1], [x, H, cz], c, 0.4, true);
  }
}

export function portShape() {
  const b = new Builder(31);
  // quay, water and the detached breakwater with its lighthouse
  b.line([-14, 0.02, -1], [13, 0.02, -1], PAL.steelHi, 1.5);
  b.line([-14, 0.02, -0.5], [4, 0.02, -0.5], PAL.steelDim, 0.6);
  b.line([-14, 0.02, 2.5], [4, 0.02, 2.5], PAL.steelDim, 0.6);
  b.quad([-14, -0.25, -18], [32, 0, 0], [0, 0, 16.8], PAL.water, 1);
  for (let z = -17; z < -1.5; z += 1.4) b.line([-14, -0.2, z], [18, -0.2, z], PAL.water, 0.3, false);
  for (const [z, y] of [[-12.8, 0.35], [-13.2, 0.35], [-12.2, -0.2], [-13.8, -0.2]]) b.line([-14, y, z], [3, y, z], y > 0 ? PAL.steel : PAL.steelDim, y > 0 ? 0.9 : 0.4, y > 0);
  for (let x = -14; x <= 3; x += 0.7) {
    b.line([x, 0.35, -12.8], [x, -0.2, -12.2], PAL.steelDim, 0.3, false);
    b.line([x, 0.35, -13.2], [x, -0.2, -13.8], PAL.steelDim, 0.3, false);
  }
  b.cyl(3.6, 0.3, -13, 0.32, 2.6, PAL.steelHi, 0.8, { n: 10, verts: 5, mid: [1.3] });
  b.ring(3.6, 3.1, -13, 0.45, 12, PAL.steelHi, 0.6);

  // berth 1: container vessel worked by three STS cranes
  berthedShip(b, -1.5);
  for (const cx of PORT.cranes) crane(b, cx, cx === PORT.live);
  containerYard(b);

  // berth 2: bulk berth with a ship-loader, conveyors and the ore / coal stockyard
  const sx = 8.5;
  for (const dx of [-0.6, 0.6]) {
    b.line([sx + dx, 0, -0.6], [sx + dx, 4.0, -0.6], PAL.steel, 1);
    b.line([sx + dx, 0, 1.0], [sx + dx, 4.0, 1.0], PAL.steel, 1);
    b.line([sx + dx, 4.0, -0.6], [sx + dx, 4.0, 1.0], PAL.steel, 0.8);
  }
  b.line([sx - 0.6, 4.0, -0.6], [sx + 0.6, 4.0, -0.6], PAL.steel, 0.8);
  b.line([sx, 4.2, 0.4], [sx, 3.4, -4.6], PAL.steelHi, 1.1);
  b.line([sx, 4.6, 0.4], [sx, 3.4, -4.6], PAL.steelDim, 0.5);
  b.line([sx, 3.4, -4.6], [sx, 2.0, -4.8], PAL.steelHi, 0.7);
  const conv = PORT.conveyor;
  b.path(conv, PAL.steelHi, 0.9);
  for (let i = 0; i < conv.length - 1; i++) {
    const [a, c] = [conv[i], conv[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 1.3));
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((c[0] - a[0]) * k) / n, z = a[2] + ((c[2] - a[2]) * k) / n;
      b.line([x, 0, z], [x, 1.15, z], PAL.steelDim, 0.35);
    }
  }
  PORT.piles.forEach((z, i) => stockpile(b, PORT.pileX, z, 6.0, 1.6, 1.3, i === 1 ? PAL.steel : PAL.accent));
  for (const z of [3.6, 3.8]) b.line([5.2, 0.02, z], [12.2, 0.02, z], PAL.steelDim, 0.4, false);
  b.box(7, 0, 3.7, 1.1, 0.6, 0.8, PAL.steelHi, 0.8);
  b.line([7, 0.6, 3.7], [7, 2.3, 3.7], PAL.steel, 0.8);
  b.line([7, 2.2, 3.7], [10.4, 1.4, 2.7], PAL.steelHi, 0.9);
  b.line([7, 2.3, 3.7], [5.6, 1.7, 4.2], PAL.steel, 0.6);

  // rail sidings behind the stockyard
  for (const z of [PORT.rail - 0.2, PORT.rail + 0.2]) b.line([-14, 0.03, z], [14, 0.03, z], PAL.steelDim, 0.6);
  for (let x = -14; x < 14; x += 0.5) b.line([x, 0.02, PORT.rail - 0.3], [x, 0.02, PORT.rail + 0.3], PAL.steelDim, 0.2, false);
  return b.bake(POOL, 0.88);
}

// ================================================================ 03 · Airport Management System

function terminal(b) {
  const x0 = -11, x1 = 5, zf = -2, zb = -7;
  const roofY = (x, z) => 3.0 + 1.0 * Math.sin((Math.PI * (z - zf)) / (zb - zf)) + 0.22 * Math.sin(x * 0.45);
  const steps = 10;
  for (let x = x0; x <= x1 + 0.01; x += 0.8) {
    const rib = [];
    for (let k = 0; k <= steps; k++) {
      const z = zf + ((zb - zf) * k) / steps;
      rib.push([x, roofY(x, z), z]);
    }
    b.path(rib, x === x0 || x > x1 - 0.5 ? PAL.steelHi : PAL.steel, 0.7);
    b.line([x, 0, zf], [x, roofY(x, zf), zf], PAL.steelDim, 0.5);
  }
  for (let k = 0; k <= 4; k++) {
    const z = zf + ((zb - zf) * k) / 4;
    const pts = [];
    for (let x = x0; x <= x1 + 0.01; x += 0.8) pts.push([x, roofY(x, z), z]);
    b.path(pts, k === 2 ? PAL.cyanDim : PAL.steel, 0.8);
  }
  for (const y of [1.1, 2.2]) b.line([x0, y, zf], [x1, y, zf], PAL.steelDim, 0.6);
  b.rect((x0 + x1) / 2, 0, (zf + zb) / 2, x1 - x0, zf - zb, PAL.steel, 0.8);
  for (let x = x0; x <= x1 + 0.01; x += 1.6) b.line([x, 0, zb], [x, roofY(x, zb), zb], PAL.steelDim, 0.4);
  b.quad([x0, 0, zf], [x1 - x0, 0, 0], [0, 3.0, 0], PAL.cyanDim, 0.6);

  for (const px of [-8, -3, 2]) {
    b.box(px, 0, -9.0, 1.4, 1.7, 4.0, PAL.steel, 0.8);
    b.line([px + 0.7, 1.3, -10.2], [px + 2.3, 1.3, -11.6], PAL.steelHi, 0.6);
    aircraft(b, px + 2.6, -13.6);
    b.rect(px + 2.6, 0.02, -13.6, 5, 5.4, PAL.cyanDim, 0.3, false);
  }
}

export function aircraft(b, cx, cz, s = 0.85) {
  const P = (l, y, r) => [cx + r * s, y * s, cz + l * s];
  const R = 0.32, yc = 1.15, L0 = -2.6, L1 = 2.2;
  const rim = [[R, 0], [-R, 0], [0, R], [0, -R]];
  for (const [dy, dr] of rim) {
    b.line(P(L0 + 0.4, yc + dy * 0.8, dr * 0.8), P(L1, yc + dy, dr), PAL.steelHi, 0.8);
    b.line(P(L1, yc + dy, dr), P(L1 + 0.55, yc - 0.05, 0), PAL.steelHi, 0.6);
    b.line(P(L0 + 0.4, yc + dy * 0.8, dr * 0.8), P(L0, yc + 0.25, 0), PAL.steelHi, 0.6);
  }
  for (const l of [-1.6, -0.4, 0.8, 1.8]) {
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pts.push(P(l, yc + Math.cos(a) * R, Math.sin(a) * R));
    }
    b.path(pts, PAL.steelDim, 0.4, true, true);
  }
  for (const sd of [-1, 1]) {
    b.path([P(0.7, yc - 0.15, sd * R), P(-0.5, yc - 0.05, sd * 2.7), P(-1.0, yc - 0.05, sd * 2.7), P(-0.6, yc - 0.15, sd * R)], PAL.steel, 0.8);
    b.line(P(0.5, yc - 0.5, sd * 1.15), P(-0.3, yc - 0.5, sd * 1.15), PAL.steelHi, 0.6);
    b.path([P(-1.9, yc + 0.1, sd * 0.2), P(-2.45, yc + 0.15, sd * 1.05), P(-2.65, yc + 0.15, sd * 1.05), P(-2.4, yc + 0.1, sd * 0.2)], PAL.steel, 0.6);
  }
  b.path([P(-1.7, yc + R, 0), P(-2.5, yc + 1.35, 0), P(-2.7, yc + 1.35, 0), P(-2.55, yc + 0.3, 0)], PAL.steel, 0.7);
}

// The departing aircraft: same airframe at full scale, with nav and strobe lights.
export function planeModel(b) {
  aircraft(b, 0, 0, 1);
  b.spot([-2.7, 0.06, 0], PAL.accent, 8, 0.05);
  b.spot([2.7, 0.06, 0], PAL.green, 8, 0.05);
  b.spot([0, 2.5, -2.6], PAL.white, 8, 0.05);
  b.spot([0, 1.1, 2.7], PAL.white, 10, 0.06);
}

function tower(b, cx, cz) {
  const oct = (r, y) => Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  });
  const base = oct(0.5, 0), top = oct(0.5, 6.8);
  base.forEach((p, i) => b.line(p, top[i], PAL.steel, 0.9));
  for (let y = 0; y <= 6.8; y += 1.7) b.path(oct(0.5, y), PAL.steelDim, 0.5, true, true);
  const c0 = oct(0.95, 6.9), c1 = oct(1.25, 7.9), c2 = oct(1.05, 8.3);
  b.path(c0, PAL.steelHi, 0.8, true, true);
  b.path(c1, PAL.cyan, 0.8, true, true);
  b.path(c2, PAL.steelHi, 0.8, true, true);
  c0.forEach((p, i) => {
    b.line(p, c1[i], PAL.steelHi, 0.6);
    b.line(c1[i], c2[i], PAL.steel, 0.4);
  });
  b.line([cx, 8.3, cz], [cx, 9.6, cz], PAL.steelHi, 0.6);
  b.spot([cx, 9.6, cz], PAL.accent, 12, 0.06);
}

export const AIRPORT = { runwayZ: -18.2, tower: [9, -9] };

export function airportShape() {
  const b = new Builder(53);
  const rz = AIRPORT.runwayZ;
  b.rect(0, 0.02, rz, 40, 1.6, PAL.steelDim, 0.6, false);
  for (let x = -19; x < 19; x += 1.6) b.line([x, 0.02, rz], [x + 0.8, 0.02, rz], PAL.cyanDim, 0.8, false);
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) b.line([s * 19.4, 0.02, rz - 0.6 + k * 0.24], [s * 18.6, 0.02, rz - 0.6 + k * 0.24], PAL.white, 0.4, false);
  b.line([-15, 0.02, -16.3], [15, 0.02, -16.3], PAL.navy, 0.6, false);
  for (const x of [-12, 0, 12]) b.line([x, 0.02, -16.3], [x + 1.6, 0.02, rz + 0.8], PAL.navy, 0.5, false);
  terminal(b);
  tower(b, ...AIRPORT.tower);
  const road = [];
  for (let x = -12; x <= 7; x += 1) road.push([x, 0.02, 0.9 + 0.25 * Math.sin(x * 0.3)]);
  b.path(road, PAL.cyanDim, 0.8, false);
  b.line([-11, 0.02, -0.6], [5, 0.02, -0.6], PAL.steelDim, 0.5, false);
  b.box(-6.5, 0, 3.6, 6, 1.8, 2.4, PAL.steelDim, 0.7);
  b.rect(-6.5, 0.9, 3.6, 6, 2.4, PAL.steelDim, 0.5);
  return b.bake(POOL, 0.86);
}

// ================================================================ 04 · Smart Campus (industrial park)

export const PARK = {
  sheds: [[-6.6, -5.6, 9.6, 2.6, 4.0], [6.6, -5.6, 9.6, 2.6, 4.0]],
  shedC: [-8.2, 4.8, 6.4, 2.4, 3.6],
  office: [7.2, 4.8, 4.0, 4.4, 2.8],
  fence: [-13.6, 13.6, -9.4, 9.4],
  sub: [11.4, 1.6],
  tank: [-11.8, 0.9],
  spine: -1.5,
  // dock-door x positions on the front face (z = -3.6) of the two north sheds
  docks: [-6.6, 6.6].flatMap((X) => [-4.2, -3, -1.8, -0.6, 0.6, 1.8, 3, 4.2].map((d) => X + d)),
};

function shed(b, x, z, sx, sy, sz, docksOn) {
  b.box(x, 0, z, sx, sy, sz, PAL.steel, 1);
  const rY = sy + 0.45;
  b.line([x - sx / 2, rY, z], [x + sx / 2, rY, z], PAL.steelHi, 0.8);
  for (let xx = x - sx / 2; xx <= x + sx / 2 + 1e-3; xx += sx / 6) {
    b.path([[xx, sy, z - sz / 2], [xx, rY, z], [xx, sy, z + sz / 2]], PAL.steel, xx === x - sx / 2 || xx > x + sx / 2 - 0.1 ? 0.8 : 0.4, xx === x - sx / 2 || xx > x + sx / 2 - 0.1);
  }
  // rooftop solar rows on both slopes
  for (const s of [-1, 1]) {
    const zE = z + (s * sz) / 2;
    b.quad([x - sx / 2 + 0.3, sy + 0.04, zE - s * 0.15], [sx - 0.6, 0, 0], [0, 0.4, -s * (sz / 2 - 0.35)], PAL.blue, 0.55);
    for (let k = 1; k < 4; k++) {
      const f = k / 4;
      b.line([x - sx / 2 + 0.3, sy + 0.04 + 0.4 * f, zE - s * (0.15 + (sz / 2 - 0.35) * f)], [x + sx / 2 - 0.3, sy + 0.04 + 0.4 * f, zE - s * (0.15 + (sz / 2 - 0.35) * f)], PAL.blue, 0.3, false);
    }
  }
  if (docksOn === 'front') {
    const fz = z + sz / 2;
    for (let d = -4.2; d <= 4.21; d += 1.2) {
      b.path([[x + d - 0.4, 0.15, fz + 0.01], [x + d - 0.4, 1.45, fz + 0.01], [x + d + 0.4, 1.45, fz + 0.01], [x + d + 0.4, 0.15, fz + 0.01]], PAL.steelHi, 0.5);
      b.line([x + d - 0.45, 1.6, fz], [x + d + 0.45, 1.6, fz + 0.3], PAL.steelDim, 0.3, false);
    }
  } else if (docksOn === 'east') {
    const fx = x + sx / 2;
    for (let d = -1.2; d <= 1.21; d += 1.2) b.path([[fx + 0.01, 0.15, z + d - 0.4], [fx + 0.01, 1.45, z + d - 0.4], [fx + 0.01, 1.45, z + d + 0.4], [fx + 0.01, 0.15, z + d + 0.4]], PAL.steelHi, 0.5);
  }
}

function officeBlock(b, x, z, sx, sy, sz) {
  b.box(x, 0, z, sx, sy, sz, PAL.steelHi, 1.1);
  for (let y = 0.9; y < sy - 0.1; y += 0.9) b.rect(x, y, z, sx, sz, PAL.steelDim, 0.5);
  const cols = Math.round(sx / 0.5);
  for (let k = 1; k < cols; k++) {
    const xx = x - sx / 2 + (k * sx) / cols;
    b.line([xx, 0, z + sz / 2], [xx, sy, z + sz / 2], PAL.steelDim, 0.35, false);
  }
  b.quad([x - sx / 2, 0, z + sz / 2], [sx, 0, 0], [0, sy, 0], PAL.cyanDim, 0.5);
}

export function parkShape() {
  const b = new Builder(43);
  const [fx0, fx1, fz0, fz1] = PARK.fence;
  for (const s of PARK.sheds) shed(b, ...s, 'front');
  shed(b, ...PARK.shedC, 'east');
  officeBlock(b, ...PARK.office);

  // spine road, gate road and parking
  const sp = PARK.spine;
  for (const z of [sp - 0.6, sp + 0.6]) b.line([fx0 + 0.4, 0.02, z], [fx1 - 0.4, 0.02, z], PAL.steelDim, 0.5, false);
  for (let x = fx0 + 0.6; x < fx1 - 0.6; x += 0.9) b.line([x, 0.02, sp], [x + 0.4, 0.02, sp], PAL.cyanDim, 0.35, false);
  for (const x of [-0.6, 0.6]) b.line([x, 0.02, sp + 0.6], [x, 0.02, fz1], PAL.steelDim, 0.5, false);
  for (let z = sp + 1; z < fz1; z += 0.9) b.line([0, 0.02, z], [0, 0.02, z + 0.4], PAL.cyanDim, 0.35, false);
  for (let x = 3; x <= 11.01; x += 0.9) b.line([x, 0.02, 7.2], [x, 0.02, 8.4], PAL.steelDim, 0.3, false);
  b.line([3, 0.02, 8.4], [11, 0.02, 8.4], PAL.steelDim, 0.3, false);
  for (const x of [3.4, 4.9, 6.4]) {
    b.box(x, 0, 7.0, 0.28, 0.9, 0.22, PAL.steelHi, 0.6);
    b.spot([x, 0.75, 7.12], PAL.green, 6, 0.04);
  }

  // perimeter fence with a gated entry, guard house and corner cameras
  const post = (x, z) => b.line([x, 0, z], [x, 0.7, z], PAL.steelDim, 0.35);
  for (let x = fx0; x <= fx1 + 1e-3; x += 1.2) {
    post(x, fz0);
    if (Math.abs(x) > 1.3) post(x, fz1);
  }
  for (let z = fz0; z <= fz1 + 1e-3; z += 1.2) {
    post(fx0, z);
    post(fx1, z);
  }
  b.path([[-1.3, 0.7, fz1], [fx0, 0.7, fz1], [fx0, 0.7, fz0], [fx1, 0.7, fz0], [fx1, 0.7, fz1], [1.3, 0.7, fz1]], PAL.steel, 0.6);
  b.box(2.3, 0, fz1 - 0.6, 1.2, 1.1, 1.0, PAL.steelHi, 0.8);
  b.line([-1.3, 0, fz1], [-1.3, 0.95, fz1], PAL.steelHi, 0.6);
  for (const [x, z] of [[fx0, fz0], [fx1, fz0], [fx0, fz1], [fx1, fz1]]) {
    b.line([x, 0.7, z], [x, 1.5, z], PAL.steel, 0.5);
    b.spot([x, 1.5, z], PAL.accent, 8, 0.05);
  }

  // utilities: substation and water tank
  const [ux, uz] = PARK.sub;
  b.rect(ux, 0.02, uz, 2.4, 2.0, PAL.steelDim, 0.6);
  for (const dx of [-0.55, 0.55]) {
    b.box(ux + dx, 0, uz, 0.7, 0.9, 0.9, PAL.steelHi, 0.8);
    for (const k of [-0.2, 0, 0.2]) b.line([ux + dx + k, 0.9, uz], [ux + dx + k, 1.4, uz], PAL.steel, 0.4);
  }
  const [tx, tz] = PARK.tank;
  b.cyl(tx, 0, tz, 0.85, 1.7, PAL.steel, 0.8, { mid: [0.85] });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.line([tx + Math.cos(a) * 0.85, 1.7, tz + Math.sin(a) * 0.85], [tx, 2.2, tz], PAL.steelDim, 0.4);
  }

  // trees and street lights along the spine
  for (let x = -12; x <= 12; x += 2.4) if (Math.abs(x) > 1.5) tree(b, x, sp + 1.3, 0.85);
  for (let x = -11; x <= 11; x += 3.6) {
    b.line([x, 0, sp - 0.95], [x, 1.5, sp - 0.95], PAL.steelDim, 0.4);
    b.spot([x, 1.55, sp - 0.95], PAL.white, 4, 0.04);
  }
  return b.bake(POOL, 0.85);
}

// ================================================================ 05 · Mall Management System

export const MALL = {
  fh: 1.9, floors: 3,
  out: [9, 5.2], shop: [6.3, 3.6], walk: [4.9, 2.75], atr: [3.7, 1.9],
  lift: [3.0, 0],
  // escalators: [x0, y0, z0, x1, y1, z1]
  esc: [
    [0.8, 0, -0.38, -3.5, 1.9, -0.38],
    [0.8, 0, 0.38, -3.5, 1.9, 0.38],
    [1.05, 1.9, 1.72, 1.05, 3.8, -1.72],
    [1.75, 1.9, 1.62, 1.75, 3.8, -1.62],
  ],
  parking: { z: [7.3, 8.9], x: [-8.5, 8.5], step: 0.9 },
};

export function mallShape() {
  const b = new Builder(83);
  const { fh, floors, out, shop, atr } = MALL;
  const E = (rx, rz, a, y) => [Math.cos(a) * rx, y, Math.sin(a) * rz];
  const roofY = floors * fh, N = 18;
  for (let f = 0; f <= floors; f++) {
    const y = f * fh;
    b.ellipse(0, y, 0, out[0], out[1], 72, f === floors ? PAL.steelHi : PAL.steel, 1);
    if (f < floors) {
      b.ellipse(0, y + 0.02, 0, shop[0], shop[1], 60, PAL.steelDim, 0.6);
      b.ellipse(0, y + 1.45, 0, shop[0], shop[1], 60, PAL.steelDim, 0.45);
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2 + 0.09, a2 = ((k + 1) / N) * Math.PI * 2 + 0.09;
        const p = E(shop[0], shop[1], a, y), q = E(out[0], out[1], a, y), p2 = E(shop[0], shop[1], a2, y);
        b.line(p, q, PAL.steelDim, 0.35, false);
        b.line(p, [p[0], y + 1.45, p[2]], PAL.steelDim, 0.45);
        b.quad(p, [p2[0] - p[0], 0, p2[2] - p[2]], [0, 1.4, 0], PAL.cyanDim, 0.32);
      }
    }
    if (f > 0) {
      b.ellipse(0, y, 0, atr[0], atr[1], 52, PAL.steelHi, 0.9);
      if (f < floors) b.ellipse(0, y + 0.5, 0, atr[0], atr[1], 52, PAL.steelDim, 0.5);
    }
  }
  for (let k = 0; k < 28; k++) {
    const p = E(out[0], out[1], (k / 28) * Math.PI * 2, 0);
    b.line(p, [p[0], roofY, p[2]], PAL.steelDim, 0.5);
  }
  for (let k = 0; k < 8; k++) {
    const p = E(atr[0] + 0.15, atr[1] + 0.15, (k / 8) * Math.PI * 2 + Math.PI / 8, 0);
    b.line(p, [p[0], roofY, p[2]], PAL.steel, 0.6);
  }
  // glass dome over the atrium
  const dome = 1.7;
  for (const phi of [0.35, 0.7, 1.05, 1.35]) b.ellipse(0, roofY + Math.sin(phi) * dome, 0, atr[0] * Math.cos(phi), atr[1] * Math.cos(phi), 44, PAL.cyanDim, 0.6);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2, pts = [];
    for (let s = 0; s <= 6; s++) {
      const phi = (s / 6) * (Math.PI / 2);
      pts.push([Math.cos(a) * atr[0] * Math.cos(phi), roofY + Math.sin(phi) * dome, Math.sin(a) * atr[1] * Math.cos(phi)]);
    }
    b.path(pts, PAL.steelHi, 0.5);
  }
  // escalators: stringers, handrails and a haze of steps
  for (const [x0, y0, z0, x1, y1, z1] of MALL.esc) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = (-dz / l) * 0.26, nz = (dx / l) * 0.26;
    for (const s of [-1, 1]) {
      b.line([x0 + nx * s, y0, z0 + nz * s], [x1 + nx * s, y1, z1 + nz * s], PAL.steelHi, 0.8);
      b.line([x0 + nx * s, y0 + 0.5, z0 + nz * s], [x1 + nx * s, y1 + 0.5, z1 + nz * s], PAL.steel, 0.5);
    }
    b.quad([x0 - nx, y0, z0 - nz], [dx, y1 - y0, dz], [nx * 2, 0, nz * 2], PAL.steelDim, 0.5);
  }
  // panoramic lift shaft
  const [lx, lz] = MALL.lift;
  for (const [dx, dz] of [[-0.32, -0.32], [0.32, -0.32], [0.32, 0.32], [-0.32, 0.32]]) b.line([lx + dx, 0, lz + dz], [lx + dx, roofY + 0.5, lz + dz], PAL.steelHi, 0.6);
  b.box(lx, roofY + 0.5, lz, 0.75, 0.35, 0.75, PAL.steelHi, 0.6);
  // main entrance canopy and the surface car park
  b.box(0, 2.2, out[1] + 0.5, 3.6, 0.22, 1.2, PAL.steelHi, 0.8);
  for (const x of [-1.6, 1.6]) b.line([x, 0, out[1] + 1.0], [x, 2.2, out[1] + 1.0], PAL.steel, 0.6);
  const { z: pz, x: px, step } = MALL.parking;
  for (const zr of pz) {
    for (let x = px[0]; x <= px[1] + 1e-3; x += step) b.line([x, 0.02, zr - 0.55], [x, 0.02, zr + 0.55], PAL.steelDim, 0.35, false);
    b.line([px[0], 0.02, zr - 0.55], [px[1], 0.02, zr - 0.55], PAL.steelDim, 0.3, false);
  }
  b.rect(0, 0.02, 8.1, 18.4, 3.1, PAL.cyanDim, 0.5, false);
  return b.bake(POOL, 0.85);
}

// ================================================================ 06 · Smart Food Manufacturing

export const FOOD = {
  silos: [-12.2, -10.6, -9.0], siloZ: -2.6, siloY: [1.3, 5.3],
  mixers: [[-6.6, -1.6], [-6.6, 1.5]],
  belt: 0.85,
  oven: [-3.6, 5.4], ovenZ: 0.8, ovenY: [0.5, 2.0], zones: 4,
  spiral: [8.4, 0], sR: 1.1, sY: [0.85, 2.5], turns: 3,
  qc: 6.4, pack: 12.0, pallet: [13.4, 2.4],
};

export const spiralPoint = (u) => {
  const { spiral: [cx, cz], sR, sY, turns } = FOOD;
  const a = Math.PI + u * turns * Math.PI * 2;
  return [cx + Math.cos(a) * sR, sY[0] + (sY[1] - sY[0]) * u, cz + Math.sin(a) * sR];
};

function conveyor(b, x0, x1, y = FOOD.belt, z = 0) {
  b.box((x0 + x1) / 2, y - 0.12, z, x1 - x0, 0.12, 0.6, PAL.steelHi, 0.8);
  for (let x = x0 + 0.3; x <= x1 - 0.2; x += 1.2) {
    b.line([x, 0, z - 0.26], [x, y - 0.12, z - 0.26], PAL.steelDim, 0.35);
    b.line([x, 0, z + 0.26], [x, y - 0.12, z + 0.26], PAL.steelDim, 0.35);
  }
  for (let x = x0; x <= x1; x += 0.35) b.line([x, y, z - 0.28], [x, y, z + 0.28], PAL.steelDim, 0.2, false);
}

export function foodShape() {
  const b = new Builder(97);
  const F = FOOD;
  b.rect(0.5, 0.02, 0, 29, 9.6, PAL.steelDim, 0.6, false);
  for (let x = -13.5; x <= 14.6; x += 4) {
    b.line([x, 0, -4.8], [x, 5.4, -4.8], PAL.steel, 0.7);
    b.path([[x, 5.4, -4.8], [x, 6.1, -2.4]], PAL.steelDim, 0.4);
  }
  b.line([-13.5, 5.4, -4.8], [14.5, 5.4, -4.8], PAL.steel, 0.7);
  for (const z of [-3.2, 3.2]) for (let x = -12.5; x < 13.5; x += 1.2) b.line([x, 0.02, z], [x + 0.6, 0.02, z], PAL.greenDim, 0.5, false);

  // ingredient silos with cone bottoms, legs and a pneumatic line to the mixers
  const [sy0, sy1] = F.siloY;
  for (const x of F.silos) {
    b.cyl(x, sy0, F.siloZ, 0.7, sy1 - sy0, PAL.steel, 1, { mid: [1.3, 2.6], verts: 8 });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      b.line([x + Math.cos(a) * 0.7, sy0, F.siloZ + Math.sin(a) * 0.7], [x + Math.cos(a) * 0.12, 0.45, F.siloZ + Math.sin(a) * 0.12], PAL.steelDim, 0.5);
    }
    for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) b.line([x + dx, 0, F.siloZ + dz], [x + dx, sy0, F.siloZ + dz], PAL.steelDim, 0.5);
    b.ellipse(x, sy1 + 0.25, F.siloZ, 0.35, 0.35, 10, PAL.steelHi, 0.5);
  }
  b.path([[-12.2, 0.45, -2.6], [-12.2, 0.3, -1.0], [-7.6, 0.3, -1.0], [-7.6, 2.6, -1.0], [-6.6, 2.6, -1.6]], PAL.cyanDim, 0.6);
  b.path([[-7.6, 2.6, -1.0], [-7.6, 2.6, 1.5], [-6.6, 2.6, 1.5]], PAL.cyanDim, 0.6);

  // mixers on legs with drive motors and discharge chutes onto the line
  for (const [x, z] of F.mixers) {
    b.cyl(x, 0.7, z, 0.75, 1.5, PAL.steelHi, 1, { mid: [0.75], verts: 8 });
    for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) b.line([x + dx, 0, z + dz], [x + dx, 0.7, z + dz], PAL.steelDim, 0.5);
    b.box(x, 2.2, z, 0.5, 0.45, 0.5, PAL.steel, 0.7);
    b.line([x, 0.7, z], [-5.3, F.belt, 0], PAL.steelDim, 0.5);
  }

  // line: pre-oven, tunnel oven, cooler infeed, spiral cooler, decline, packaging
  conveyor(b, -5.6, F.oven[0]);
  conveyor(b, F.oven[0], F.oven[1]);
  conveyor(b, F.oven[1], 7.3);
  const [ox0, ox1] = F.oven, [oy0, oy1] = F.ovenY, oz = F.ovenZ;
  b.box((ox0 + ox1) / 2, oy0, 0, ox1 - ox0, oy1 - oy0, oz * 2, PAL.steelHi, 1.2);
  const zl = (ox1 - ox0) / F.zones;
  for (let k = 0; k <= F.zones; k++) {
    const x = ox0 + k * zl;
    b.path([[x, oy0, oz], [x, oy1, oz], [x, oy1, -oz], [x, oy0, -oz]], PAL.steel, 0.7);
    if (k < F.zones) {
      const cx = x + zl / 2;
      b.cyl(cx, oy1, -0.25, 0.16, 1.0, PAL.steel, 0.6, { n: 8, verts: 4 });
      b.quad([cx - 0.5, oy0 + 0.25, oz + 0.01], [1.0, 0, 0], [0, 0.55, 0], PAL.accentDim, 0.7);
      b.spot([cx + 0.7, oy0 + 0.9, oz + 0.02], PAL.accent, 5, 0.04);
    }
  }
  for (let x = ox0; x <= ox1; x += 0.5) b.line([x, oy0, oz], [x, oy1, oz], PAL.steelDim, 0.25, false);
  const helix = [];
  for (let k = 0; k <= 120; k++) helix.push(spiralPoint(k / 120));
  b.path(helix, PAL.steelHi, 1);
  const [sx, sz] = F.spiral;
  b.cyl(sx, 0.4, sz, F.sR + 0.3, F.sY[1] + 0.5, PAL.steelDim, 0.6, { n: 20, verts: 6 });
  b.cyl(sx, 0.4, sz, 0.35, F.sY[1] + 0.3, PAL.steel, 0.5, { n: 10, verts: 4 });
  const out = spiralPoint(1);
  b.path([out, [out[0] + 0.4, out[1], out[2]], [11.1, F.belt + 0.05, 0]], PAL.steelHi, 0.9);
  conveyor(b, 11.1, F.pack - 0.8);
  // computer-vision QC gantry after the oven
  b.path([[F.qc, 0, -0.7], [F.qc, 2.3, -0.7], [F.qc, 2.3, 0.7], [F.qc, 0, 0.7]], PAL.steelHi, 0.9);
  b.box(F.qc, 1.9, 0, 0.4, 0.38, 0.4, PAL.cyan, 0.8);
  b.spot([F.qc, 1.85, 0], PAL.cyan, 14, 0.07);
  // packaging machine, palletiser cell and finished pallets
  b.box(F.pack, 0, 0, 1.6, 1.6, 1.3, PAL.steel, 1);
  b.quad([F.pack - 0.6, 0.6, 0.66], [1.2, 0, 0], [0, 0.7, 0], PAL.cyanDim, 0.6);
  b.spot([F.pack + 0.6, 1.3, 0.67], PAL.green, 6, 0.04);
  const [px, pz] = F.pallet;
  b.box(px, 0, pz - 1.2, 0.5, 0.45, 0.5, PAL.steelHi, 0.8);
  for (const [x, z, n] of [[px - 0.6, pz + 0.3, 3], [px + 0.6, pz + 0.3, 2]]) {
    b.box(x, 0, z, 1.0, 0.14, 1.0, PAL.steelDim, 0.5);
    for (let k = 0; k < n; k++) b.box(x, 0.14 + k * 0.42, z, 0.95, 0.4, 0.95, PAL.amber, 0.45);
  }
  return b.bake(POOL, 0.86);
}

// ================================================================ 07 · Cold Storage Management System

export const COLD = {
  x0: -11, x1: 7, z0: -5.4, z1: 3.4, H: 4.4,
  walls: [-4, 2],
  racks: [-9.7, -7.9, -6.1, -2.9, -1.1, 0.7],
  rackZ: [-4.9, 1.3],
  levels: [0.05, 1.0, 1.95, 2.9],
  evaps: [[-8.8, -4.9], [-6.2, -4.9], [-2.4, -4.9], [0.4, -4.9]],
  docks: [3.2, 4.8, 6.4],
  condensers: [[-8.4, -2.2], [-5.0, -2.2], [-1.6, -2.2]],
  plant: [9.2, -3.1],
};

export function coldShape() {
  const b = new Builder(73);
  const C = COLD, { x0, x1, z0, z1, H } = C;
  b.rect((x0 + x1) / 2, 0.02, (z0 + z1) / 2, x1 - x0, z1 - z0, PAL.steel, 0.8);
  b.rect((x0 + x1) / 2, H, (z0 + z1) / 2, x1 - x0, z1 - z0, PAL.steelHi, 1);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [C.walls[0], z1], [C.walls[1], z1]]) b.line([x, 0, z], [x, H, z], PAL.steel, 1);
  // insulated panel walls (back, sides, partitions); the front stays open as a cutaway
  for (let x = x0; x <= x1 + 1e-3; x += 0.6) b.line([x, 0, z0], [x, H, z0], PAL.iceDim, 0.3, false);
  for (const x of [x0, x1, ...C.walls]) {
    for (let z = z0; z <= z1 + 1e-3; z += 0.6) b.line([x, 0, z], [x, H, z], PAL.iceDim, 0.25, false);
    b.line([x, H, z0], [x, H, z1], PAL.steel, 0.7);
  }
  for (let x = x0; x <= x1; x += 1.5) b.line([x, H, z0], [x, H, z1], PAL.steelDim, 0.25, false);
  // pallet racking with stock
  const r = b.r, [rz0, rz1] = C.rackZ, bay = (rz1 - rz0) / 5;
  for (const rx of C.racks) {
    for (let k = 0; k <= 5; k++) {
      const z = rz0 + k * bay;
      for (const s of [-0.45, 0.45]) b.line([rx + s, 0, z], [rx + s, 3.6, z], PAL.steel, 0.6);
    }
    for (const y of C.levels.slice(1).concat(3.6)) for (const s of [-0.45, 0.45]) b.line([rx + s, y, rz0], [rx + s, y, rz1], PAL.steelDim, 0.5);
    for (let k = 0; k < 5; k++) {
      for (const y of C.levels) {
        if (r() < 0.62) b.box(rx, y + 0.02, rz0 + (k + 0.5) * bay, 0.8, 0.72, 1.0, rx < C.walls[0] ? PAL.iceMid : PAL.steel, 0.3);
      }
    }
  }
  // evaporators on the back wall of each cold chamber
  for (const [ex, ez] of C.evaps) {
    b.box(ex, 3.55, ez + 0.3, 1.6, 0.55, 0.6, PAL.steelHi, 0.8);
    for (const dx of [-0.4, 0.4]) {
      const pts = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        pts.push([ex + dx + Math.cos(a) * 0.2, 3.82 + Math.sin(a) * 0.2, ez + 0.61]);
      }
      b.path(pts, PAL.ice, 0.4, true, true);
    }
  }
  // refrigerant lines to the plant room
  b.path([[x1, 4.1, -3.1], [-9.6, 4.1, -3.1]], PAL.cyanDim, 0.6);
  b.path([[x1, 3.9, -2.8], [-9.6, 3.9, -2.8]], PAL.cyanDim, 0.4);
  // dispatch: staged pallets and three dock doors with levellers
  for (const [x, z] of [[3.4, -3.2], [4.6, -3.2], [5.8, -3.2], [3.4, -1.8], [5.8, -1.8]]) b.box(x, 0, z, 0.9, 0.8, 0.9, PAL.steelHi, 0.4);
  for (const dx of C.docks) {
    b.path([[dx - 0.6, 0, z1], [dx - 0.6, 1.9, z1], [dx + 0.6, 1.9, z1], [dx + 0.6, 0, z1]], PAL.steelHi, 0.8);
    b.rect(dx, 0.35, z1 + 0.4, 1.3, 0.8, PAL.steelDim, 0.5);
    b.line([dx - 0.75, 2.05, z1], [dx + 0.75, 2.05, z1 + 0.6], PAL.steelDim, 0.4);
  }
  b.at(C.docks[0], 0, z1 + 2.15, (bb) => truckModel(bb, true)); // reefer already docked at bay 1
  // roof condensers and the compressor plant room
  for (const [cx, cz] of C.condensers) {
    b.box(cx, H, cz, 2.4, 0.7, 1.4, PAL.steel, 0.8);
    for (const dx of [-0.6, 0.6]) b.ring(cx + dx, H + 0.72, cz, 0.45, 14, PAL.steelHi, 0.5);
  }
  const [px, pz] = C.plant;
  b.box(px, 0, pz, 3.6, 2.8, 4.4, PAL.steel, 0.9);
  for (const dx of [-1.0, 0, 1.0]) {
    b.cyl(px + dx, 0.2, pz, 0.32, 1.2, PAL.steelHi, 0.7, { n: 10, verts: 4 });
    b.spot([px + dx, 1.6, pz + 0.34], PAL.green, 5, 0.04);
  }
  b.rect((x0 + x1) / 2 + 2, 0.02, (z0 + z1) / 2 + 2.6, x1 - x0 + 8, z1 - z0 + 7.5, PAL.navy, 0.5, false);
  return b.bake(POOL, 0.86);
}

// ================================================================ 08 · DCMesh data center

export const DC = { W: 1.05, H: 3.0, D: 1.2, gap: 0.12, n: 8, rows: [1.0, -2.0], units: 14 };
export const rackX = (i) => -((DC.n * DC.W + (DC.n - 1) * DC.gap) / 2) + DC.W / 2 + i * (DC.W + DC.gap);
export const unitY = (u) => 0.18 + ((u + 0.5) * (DC.H - 0.36)) / DC.units;
export const rackFront = (row) => DC.rows[row] + DC.D / 2;

// Server units that run hot until the predictive scan passes over them.
export const DC_HOT = [
  { row: 0, rack: 2, units: [8, 9, 10] },
  { row: 0, rack: 5, units: [3, 4] },
  { row: 1, rack: 6, units: [10, 11, 12] },
];

export function dataCenterShape() {
  const b = new Builder(21);
  const { W, H, D, n, rows, units } = DC;
  for (let x = -7.2; x <= 7.21; x += 0.6) b.line([x, 0.01, -3.4], [x, 0.01, 2.6], PAL.navy, 0.25, false);
  for (let z = -3.4; z <= 2.61; z += 0.6) b.line([-7.2, 0.01, z], [7.2, 0.01, z], PAL.navy, 0.25, false);

  rows.forEach((zc, ri) => {
    const fz = zc + D / 2;
    for (let i = 0; i < n; i++) {
      const x = rackX(i);
      b.box(x, 0, zc, W, H, D, PAL.steel, 1.2);
      b.path(
        [[x - W / 2 + 0.07, 0.1, fz + 0.01], [x + W / 2 - 0.07, 0.1, fz + 0.01], [x + W / 2 - 0.07, H - 0.1, fz + 0.01], [x - W / 2 + 0.07, H - 0.1, fz + 0.01]],
        PAL.steelDim, 0.6, true, true,
      );
      for (let u = 0; u < units; u++) {
        const y = unitY(u);
        b.line([x - W / 2 + 0.12, y - 0.07, fz + 0.02], [x + W / 2 - 0.12, y - 0.07, fz + 0.02], PAL.steelDim, 0.5, u % 2 === 0);
        b.spot([x + W / 2 - 0.2, y, fz + 0.03], (i + u + ri) % 5 === 0 ? PAL.blue : PAL.cyan, 3, 0.012);
      }
      b.quad([x - W / 2 + 0.1, 0.15, fz + 0.02], [W - 0.2, 0, 0], [0, H - 0.3, 0], PAL.steelDim, 1);
    }
    const L = rackX(n - 1) - rackX(0) + W + 0.4;
    b.box(0, H + 0.45, zc, L, 0.1, 0.5, PAL.steelDim, 0.6);
    for (let i = 0; i < n; i++) b.line([rackX(i), H, zc], [rackX(i), H + 0.45, zc], PAL.steelDim, 0.4);
    for (const s of [-1, 1]) {
      const x = s * (L / 2 + 0.9);
      b.box(x, 0, zc, 1.3, 2.3, D, PAL.steel, 1);
      for (let g = 0; g < 6; g++) b.line([x - 0.5 + g * 0.2, 0.3, fz + 0.01], [x - 0.5 + g * 0.2, 2.0, fz + 0.01], PAL.steelDim, 0.4);
    }
  });
  return b.bake(POOL, 0.8);
}

// DCMesh cooling: air leaves each CRAC unit and runs along the row fronts toward the centre.
export function coolingFlows(n) {
  const r = rng(61);
  const start = new Float32Array(n * 3), end = new Float32Array(n * 3), seed = new Float32Array(n);
  const crac = (DC.n * DC.W + (DC.n - 1) * DC.gap) / 2 + 0.2 + 0.9;
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    const z = DC.rows[(i >> 1) % 2] + DC.D / 2 + 0.25 + r() * 0.35;
    start.set([s * (crac - 0.4), 0.3 + r() * 1.8, z], i * 3);
    end.set([s * r() * 0.6, 0.3 + r() * 2.5, z - 0.15], i * 3);
    seed[i] = r();
  }
  return { start, end, seed };
}

// ---------------------------------------------------------------- globe

const unit = (r) => {
  const [x, y, z] = ball(r, 1);
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

export function globeShape(R) {
  const r = rng(91);
  const pos = new Float32Array(GLOBE_N * 3), col = new Float32Array(GLOBE_N * 3);
  const blobs = Array.from({ length: 24 }, () => ({ v: unit(r), a: 0.16 + r() * 0.34 }));
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < GLOBE_N; i++) {
    const y = 1 - ((i + 0.5) / GLOBE_N) * 2, rad = Math.sqrt(1 - y * y), th = i * ga;
    const x = Math.cos(th) * rad, z = Math.sin(th) * rad;
    let land = 0;
    for (const bl of blobs) {
      const d = Math.acos(Math.min(1, x * bl.v[0] + y * bl.v[1] + z * bl.v[2]));
      land = Math.max(land, 1 - d / bl.a);
    }
    const c = land > 0 ? (r() < 0.15 ? PAL.cyan : PAL.steelHi) : PAL.navy;
    const k = land > 0 ? 0.5 + 0.5 * Math.min(1, land * 3) : 0.55;
    pos.set([x * R, y * R, z * R], i * 3);
    col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  }
  return { pos, col };
}

export function globeGrid(R) {
  const out = [];
  const seg = 96;
  const push = (f) => {
    for (let k = 0; k < seg; k++) out.push(...f(k / seg), ...f((k + 1) / seg));
  };
  for (let lat = -60; lat <= 60; lat += 30) {
    const phi = THREE.MathUtils.degToRad(lat), y = R * Math.sin(phi), rr = R * Math.cos(phi);
    push((s) => [Math.cos(s * Math.PI * 2) * rr, y, Math.sin(s * Math.PI * 2) * rr]);
  }
  for (let lon = 0; lon < 180; lon += 30) {
    const l = THREE.MathUtils.degToRad(lon);
    push((s) => {
      const a = s * Math.PI * 2;
      return [Math.cos(l) * R * Math.cos(a), R * Math.sin(a), Math.sin(l) * R * Math.cos(a)];
    });
  }
  return new Float32Array(out);
}

// Great-circle arcs from `from` (unit vector) to scattered hubs, as line segments
// carrying their position along the arc (aS) so they can be drawn on progressively.
export function globeArcs(R, from, count = 9) {
  const r = rng(77);
  const a = new THREE.Vector3(...from).normalize();
  const pos = [], s = [], phase = [], col = [];
  const tmp = new THREE.Vector3(), q = new THREE.Quaternion(), qa = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    let b;
    do b = new THREE.Vector3(...unit(r));
    while (a.angleTo(b) < 0.6 || a.angleTo(b) > 1.9);
    const ang = a.angleTo(b), h = 0.06 + 0.16 * (ang / Math.PI);
    q.setFromUnitVectors(a, b);
    const c = i % 2 ? PAL.accent : PAL.cyan, ph = r();
    const steps = 48;
    let prev = null;
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      qa.identity().slerp(q, f);
      tmp.copy(a).applyQuaternion(qa).multiplyScalar(R * (1 + h * Math.sin(Math.PI * f)));
      const cur = [tmp.x, tmp.y, tmp.z, f];
      if (prev) {
        pos.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2]);
        s.push(prev[3], cur[3]);
        phase.push(ph, ph);
        col.push(...c, ...c);
      }
      prev = cur;
    }
  }
  return { pos: new Float32Array(pos), s: new Float32Array(s), phase: new Float32Array(phase), col: new Float32Array(col) };
}
