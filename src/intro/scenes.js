import * as THREE from 'three';
import { SCENE, span, ease, clamp01, lerp } from './timeline.js';
import {
  PAL, rng, Builder, DC, DC_HOT, rackX, unitY, rackFront, CITY, PORT, AIRPORT, PARK, MALL, FOOD, COLD, spiralPoint,
  coolingFlows, cityShape, portShape, airportShape, parkShape, mallShape, foodShape, coldShape, dataCenterShape,
  vesselModel, trainModel, metroModel, truckModel, planeModel, forkliftModel,
} from './shapes.js';
import { GlowPoints, FlowPoints, DotPoints, state, linesMaterial, beamMaterial, scannerMaterial, moverLinesMaterial } from './materials.js';

// One digital-twin scene per dashboard. Each owns a particle target (`state`), a wireframe,
// a camera drift (`cam`, start → end pose) and its live effects, all driven by
// `update(local, vis)` where `local` is seconds since the scene began and `vis` fades it
// in and out. Moving call-out anchors live in `follow` (see story.js).

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HDR = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const RED = [1.8, 0.06, 0.12];
const GREEN = [0.05, 1.6, 0.7];
const CYAN = [0.1, 0.9, 1.6];
const AMBER = [1.7, 0.75, 0.05];
const ORANGE = [1.8, 0.38, 0.03];
const GOLD = [1.7, 1.05, 0.12];
const ICE = [0.55, 1.15, 1.9];
const WARM = [1.5, 1.05, 0.6];

const smooth = (x) => x * x * (3 - 2 * x);
// Position (0–1) inside a repeating cycle once `start` has passed, -1 before it.
const cycle = (t, start, period) => (t < start ? -1 : ((t - start) % period) / period);
const fadeIO = (u, a = 0.08) => (u < 0 ? 0 : clamp01(u / a) * clamp01((1 - u) / a));
// Keyframes [[u, ...values]], eased between neighbours.
function keys(frames, u) {
  let i = 0;
  while (i < frames.length - 2 && u >= frames[i + 1][0]) i++;
  const a = frames[i], b = frames[i + 1];
  const k = smooth(clamp01((u - a[0]) / (b[0] - a[0] || 1)));
  return a.slice(1).map((v, j) => v + (b[j + 1] - v) * k);
}

function scene(ctx, def) {
  const shape = def.shape();
  const group = new THREE.Group();
  ctx.world.add(group);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(shape.lines.pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(shape.lines.col, 3));
  const wire = new THREE.LineSegments(g, linesMaterial(ctx.sh));
  wire.frustumCulled = false;
  group.add(wire);
  const sc = {
    ...def,
    state: state(shape),
    group,
    follow: {},
    origin: V(...def.origin),
    cam: def.cam.map(([p, t]) => ({ pos: V(...p), tgt: V(...t) })),
    update(local, vis) {
      group.visible = vis > 0;
      if (!group.visible) return sc.reset?.();
      wire.material.uniforms.uReveal.value = -0.3 + def.top * ease.out(span(local, SCENE.wire));
      wire.material.uniforms.uOpacity.value = 0.5 * vis;
      sc.props?.(local, vis);
    },
  };
  return sc;
}

// Pulsing glow markers (sensors, occupancy, chargers…).
function pulses(sh, items, speed = 3) {
  const pts = new GlowPoints(items.length, sh);
  const r = rng(items.length * 7 + 3);
  const phase = items.map(() => r() * 6.28);
  return {
    pts,
    update(opacity) {
      const t = sh.uTime.value;
      items.forEach((it, i) => pts.set(i, it.p, it.c, it.s * (0.75 + 0.35 * Math.sin(t * speed + phase[i]))));
      pts.commit();
      pts.material.uniforms.uOpacity.value = opacity;
      pts.visible = opacity > 0;
    },
  };
}

// Particles streaming between pairs of points.
function flows(sh, n, seed, pick, color) {
  const r = rng(seed);
  const start = new Float32Array(n * 3), end = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [a, b] = pick(r, i);
    start.set(a, i * 3);
    end.set(b, i * 3);
    s[i] = r();
  }
  return new FlowPoints({ start, end, seed: s }, sh, color);
}
const flowOn = (f, o) => {
  f.material.uniforms.uOpacity.value = o;
  f.visible = o > 0;
};

// A moving model: wire edges plus fixed particles, inside `body` (for pitch/roll) inside
// `group` (for position/heading).
function mover(ctx, build, { dots = 800, seed = 1, line = 0.6, haze = 1 } = {}) {
  const b = new Builder(seed);
  build(b);
  const { pos, col, lines } = b.bake(dots, haze, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lines.pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(lines.col, 3));
  const wire = new THREE.LineSegments(g, moverLinesMaterial());
  wire.frustumCulled = false;
  const pts = new DotPoints(pos, col, ctx.sh);
  const body = new THREE.Group();
  body.add(wire, pts);
  const group = new THREE.Group();
  group.add(body);
  group.visible = false;
  return {
    group,
    body,
    set(o) {
      group.visible = o > 0.002;
      wire.material.uniforms.uOpacity.value = o * line;
      pts.material.uniforms.uOpacity.value = o;
    },
  };
}

// Place a mover on a curve, facing along it.
const _tan = new THREE.Vector3();
function ride(m, curve, u) {
  const k = clamp01(u);
  curve.getPointAt(k, m.group.position);
  curve.getTangentAt(k, _tan);
  m.group.rotation.y = Math.atan2(_tan.x, _tan.z);
}

// A glowing comet trail; `at(i)` gives the position of point i (0 = head).
function trail(sh, n, color, head = 0.3) {
  const pts = new GlowPoints(n, sh);
  return {
    pts,
    update(at, opacity) {
      pts.visible = opacity > 0;
      if (!pts.visible) return;
      for (let i = 0; i < n; i++) {
        const k = 1 - i / n;
        pts.set(i, at(i), color.map((v) => v * (0.25 + 0.75 * k)), head * (0.35 + 0.65 * k));
      }
      pts.commit();
      pts.material.uniforms.uOpacity.value = opacity;
    },
  };
}

// Flat ring that ripples outwards from a point.
function ping(color, r0 = 0.3, r1 = 0.38) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: HDR(...color), side: THREE.DoubleSide, ...ADD }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  return m;
}
function ripple(m, t, period, opacity, grow = 2.5) {
  const ph = (((t / period) % 1) + 1) % 1;
  m.visible = opacity > 0;
  m.scale.setScalar(1 + ph * grow);
  m.material.opacity = (1 - ph) * opacity;
}

// A data beam along an arc from a to b, drawing on inside `at` then pulsing.
function arc(sh, a, b, lift, color, at) {
  const A = V(...a), B = V(...b), mid = A.clone().lerp(B, 0.5);
  mid.y += lift;
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, mid, B), 48, 0.024, 6, false), beamMaterial(sh, color));
  mesh.visible = false;
  return { mesh, at };
}
function drawArcs(list, local, vis, k = 1) {
  for (const b of list) {
    const s = ease.out(span(local, b.at));
    b.mesh.visible = s > 0 && vis > 0;
    b.mesh.material.uniforms.uDraw.value = s;
    b.mesh.material.uniforms.uOpacity.value = vis * k;
  }
}

// ================================================================ 01 · Smart City Liveability Index

function city(ctx) {
  const { sh } = ctx;
  const sc = scene(ctx, {
    shape: cityShape, top: 9.8, origin: [0, 0.2, -2], arc: 2.6,
    cam: [[[10, 13.5, 22], [0, 1.4, -1.2]], [[-9, 13, 21], [0, 1.4, -1.2]]],
  });
  const tone = (s) => (s >= 0.8 ? GREEN : s >= 0.65 ? CYAN : s >= 0.5 ? AMBER : RED);
  const C0 = V(0, 0, -2);
  const pillars = CITY.pillars.map(([x, z, s]) => {
    const c = tone(s);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 0.1), new THREE.MeshBasicMaterial({ color: HDR(...c.map((v) => v * 0.42)), ...ADD }));
    bar.position.set(x, 0, z);
    bar.visible = false;
    const ring = ping(c, 0.42, 0.52);
    ring.position.set(x, 0.05, z);
    return { bar, ring, c, x, z, h: 0.9 + s * 4.4, d: Math.hypot(x - C0.x, z - C0.z) };
  });
  const caps = new GlowPoints(pillars.length, sh);
  // the index scan: a ring sweeping out from the city centre, scoring wards as it passes
  const scan = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 180), new THREE.MeshBasicMaterial({ color: HDR(0.2, 0.9, 1.6), side: THREE.DoubleSide, ...ADD }));
  scan.rotation.x = -Math.PI / 2;
  scan.position.set(C0.x, 0.06, C0.z);
  const { rx, rz } = CITY;
  const traffic = flows(sh, 900, 401, (r, i) => {
    const lane = r() < 0.5 ? -0.14 : 0.14;
    if (i % 2) {
      const x = rx[Math.floor(r() * rx.length)] + lane;
      return lane > 0 ? [[x, 0.08, -9.2], [x, 0.08, 4.6]] : [[x, 0.08, 4.6], [x, 0.08, -9.2]];
    }
    const z = rz[Math.floor(r() * rz.length)] + lane;
    return lane > 0 ? [[-13.2, 0.08, z], [13.2, 0.08, z]] : [[13.2, 0.08, z], [-13.2, 0.08, z]];
  }, WARM);
  const r = rng(402);
  const sensors = pulses(sh, [
    ...CITY.buildings.filter((_, i) => i % 4 === 1).map((bd) => ({ p: V(bd.x, bd.h + 0.12, bd.z), c: r() < 0.5 ? CYAN : GREEN, s: 0.22 })),
    { p: V(9.2, 0.6, 3.1), c: RED, s: 0.7 },
  ], 2.6);
  const metro = mover(ctx, metroModel, { dots: 700, seed: 403 });
  sc.follow.metro = V();
  sc.group.add(...pillars.flatMap((p) => [p.bar, p.ring]), caps, scan, traffic, sensors.pts, metro.group);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    const R = 17 * ease.out(span(local, [0.75, 2.1]));
    scan.visible = vis > 0 && local > 0.75 && local < 2.3;
    scan.scale.setScalar(Math.max(0.01, R));
    scan.material.opacity = 0.9 * (1 - span(local, [1.5, 2.2])) * vis;
    pillars.forEach((p, i) => {
      const g = ease.outBack(clamp01((R - p.d) / 2.5));
      const h = Math.max(0.001, p.h * g);
      p.bar.visible = g > 0.001 && vis > 0;
      p.bar.scale.y = h;
      p.bar.position.y = h / 2;
      p.bar.material.opacity = 0.85 * vis;
      ripple(p.ring, t + i * 0.37, 1.6, 0.55 * vis * clamp01(g), 1.8);
      caps.set(i, V(p.x, h + 0.08, p.z), p.c, 0.36 * clamp01(g) * (0.85 + 0.15 * Math.sin(t * 4 + i)));
    });
    caps.commit();
    caps.material.uniforms.uOpacity.value = vis;
    caps.visible = vis > 0;
    flowOn(traffic, span(local, [0.9, 1.3]) * vis * 0.8);
    sensors.update(span(local, [1.0, 1.4]) * vis);

    const u = cycle(local, 0.2, 8);
    const x = u < 0 ? -12 : -12 + 32 * u;
    metro.group.position.set(x, CITY.metroY + 0.02, 0);
    metro.group.rotation.y = Math.PI / 2;
    metro.set(vis * span(local, [0.5, 0.9]) * clamp01((x + 13) / 1.5) * clamp01((17 - x) / 2));
    sc.follow.metro.set(x - 3, CITY.metroY + 0.8, 0);
  };
  return sc;
}

// ================================================================ 02 · Port Management System

function port(ctx) {
  const { sh } = ctx;
  const sc = scene(ctx, {
    shape: portShape, top: 11.2, origin: [-5, 0.3, 0], arc: 3.0,
    cam: [[[11, 18.5, 25], [1.5, 1.4, -4.8]], [[-7, 18, 25.5], [1.0, 1.4, -4.8]]],
  });
  // inbound bulk carrier following its VTMS track into berth 2
  const inbound = new THREE.CatmullRomCurve3(PORT.inbound.map(([x, z]) => V(x, 0, z)));
  const vessel = mover(ctx, vesselModel, { dots: 1500, seed: 501 });
  const route = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(PORT.inbound.map(([x, z]) => V(x, 0.06, z))), 140, 0.035, 5, false),
    beamMaterial(sh, [0.1, 0.9, 1.5]),
  );
  const wake = trail(sh, 22, [0.5, 1.0, 1.6], 0.34);
  const buoyItems = [];
  for (let u = 0.06; u < 0.7; u += 0.16) {
    const p = inbound.getPointAt(u), t = inbound.getTangentAt(u);
    const n = V(-t.z, 0, t.x).normalize();
    buoyItems.push({ p: p.clone().addScaledVector(n, 1.8).setY(0.15), c: RED, s: 0.3 });
    buoyItems.push({ p: p.clone().addScaledVector(n, -1.8).setY(0.15), c: GREEN, s: 0.3 });
  }
  buoyItems.push({ p: V(3.6, 3.15, -13), c: ORANGE, s: 0.6 });
  const buoys = pulses(sh, buoyItems, 4);

  // the live STS crane: trolley, spreader, ropes and a container moving ship → quay
  const cx = PORT.live;
  const trolley = mover(ctx, (b) => {
    b.box(0, 0, 0, 1.3, 0.45, 1.0, PAL.steelHi, 1);
    b.spot([0, 0.22, 0], PAL.cyan, 14, 0.08);
  }, { dots: 260, seed: 503 });
  const spreader = mover(ctx, (b) => {
    b.box(0, 0, 0, 2.5, 0.14, 1.0, PAL.steelHi, 1);
    for (const sx of [-1.2, 1.2]) for (const sz of [-0.45, 0.45]) b.spot([sx, 0.07, sz], PAL.amber, 3, 0.03);
  }, { dots: 260, seed: 504 });
  const box = mover(ctx, (b) => b.box(0, -0.98, 0, 2.4, 0.95, 0.9, PAL.accent, 1.2), { dots: 380, seed: 505 });
  const ropeG = new THREE.BufferGeometry();
  ropeG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  const ropes = new THREE.LineSegments(ropeG, new THREE.LineBasicMaterial({ color: HDR(0.55, 0.65, 0.85), ...ADD }));
  ropes.frustumCulled = false;

  // ore on the conveyors, quay trucks, and the export rake on the rail siding
  const conv = PORT.conveyor;
  const ore = flows(sh, 460, 506, (r, i) => {
    const k = i % (conv.length - 1);
    const [a, b] = [conv[k], conv[k + 1]];
    return [[a[0], a[1] + 0.12, a[2]], [b[0], b[1] + 0.12, b[2]]];
  }, [1.6, 0.5, 0.08]);
  const quay = flows(sh, 320, 507, (r, i) => (i % 2 ? [[-13.5, 0.15, 0.3], [2.5, 0.15, 0.3]] : [[2.5, 0.15, 1.1], [-13.5, 0.15, 1.1]]), CYAN);
  const train = mover(ctx, trainModel, { dots: 1700, seed: 502, haze: 0.9 });
  sc.follow.ship = V();
  sc.follow.train = V();
  sc.group.add(vessel.group, route, wake.pts, buoys.pts, trolley.group, spreader.group, box.group, ropes, ore, quay, train.group);

  const lp = new THREE.Vector3();
  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    const su = ease.out(span(local, [0.3, 4.2]));
    ride(vessel, inbound, su);
    vessel.group.position.y = 0.04 * Math.sin(t * 1.3);
    const shipOn = vis * span(local, [0.3, 0.8]);
    vessel.set(shipOn);
    sc.follow.ship.set(vessel.group.position.x, 3.4, vessel.group.position.z);
    wake.update((i) => inbound.getPointAt(clamp01(su - 0.17 - i * 0.012), lp).setY(0.02), shipOn * (1 - span(su, [0.88, 1])) * (su > 0.18 ? 1 : 0));
    route.material.uniforms.uDraw.value = ease.out(span(local, [0.5, 1.4]));
    route.material.uniforms.uOpacity.value = 0.65 * vis * (1 - 0.6 * span(su, [0.9, 1]));
    route.visible = vis > 0;
    buoys.update(span(local, [0.8, 1.1]) * vis);

    const cu = Math.max(0, cycle(local, 0.9, 6));
    const [z, y] = keys([[0, -5.6, 2.1], [0.16, -5.6, 5.6], [0.44, 1.6, 5.6], [0.58, 1.6, 0.95], [0.64, 1.6, 0.95], [0.76, 1.6, 5.6], [0.95, -5.6, 5.6], [1, -5.6, 2.1]], cu);
    const carry = 1 - clamp01((cu - 0.6) / 0.04) + clamp01((cu - 0.96) / 0.04);
    const craneOn = vis * span(local, [0.6, 0.9]);
    trolley.group.position.set(cx, 6.45, z);
    spreader.group.position.set(cx, y, z);
    box.group.position.set(cx, y, z);
    trolley.set(craneOn);
    spreader.set(craneOn);
    box.set(craneOn * carry);
    const rp = ropes.geometry.attributes.position;
    rp.setXYZ(0, cx - 0.3, 6.45, z);
    rp.setXYZ(1, cx - 0.3, y + 0.14, z);
    rp.setXYZ(2, cx + 0.3, 6.45, z);
    rp.setXYZ(3, cx + 0.3, y + 0.14, z);
    rp.needsUpdate = true;
    ropes.material.opacity = craneOn;
    ropes.visible = craneOn > 0;

    flowOn(ore, span(local, [1.0, 1.4]) * vis);
    flowOn(quay, span(local, [0.9, 1.3]) * vis * 0.8);
    const tu = cycle(local, 0, 10);
    const tx = 2 + 36 * tu;
    train.group.position.set(tx, 0.03, PORT.rail);
    train.group.rotation.y = Math.PI / 2;
    train.set(vis * span(local, [0.4, 0.9]) * fadeIO(tu, 0.05));
    sc.follow.train.set(tx - 4, 1.6, PORT.rail);
  };
  return sc;
}

// ================================================================ 03 · Airport Management System

function airport(ctx) {
  const { sh } = ctx;
  const sc = scene(ctx, {
    shape: airportShape, top: 9.8, origin: [-3, 0.2, -4], arc: 2.5,
    cam: [[[12, 16.5, 12], [-1.5, 0.8, -10.5]], [[-11, 16, 11.5], [-1.5, 0.8, -10.5]]],
  });
  const rz = AIRPORT.runwayZ;
  const [tx, tz] = AIRPORT.tower;
  const plane = mover(ctx, planeModel, { dots: 1700, seed: 601 });
  // ATC radar sweep over the tower cab
  const sweep = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32, 0, 0.75), new THREE.MeshBasicMaterial({ color: HDR(0.1, 0.9, 1.6), side: THREE.DoubleSide, ...ADD }));
  sweep.rotation.x = -Math.PI / 2;
  sweep.position.set(tx, 8.45, tz);
  const radarRing = ping(CYAN, 2.55, 2.62);
  radarRing.position.set(tx, 8.44, tz);
  const people = flows(sh, 600, 91, (r) => {
    const x = -10 + r() * 14;
    return [[x, 0.25, 1.0], [x * 0.7 - 1.5, 0.25, -1.9]];
  }, [0.2, 1.0, 1.6]);
  const runway = flows(sh, 180, 92, (r) => [[-19, 0.08, rz + (r() - 0.5) * 0.2], [19, 0.08, rz]], [1.2, 1.3, 1.6]);
  const bags = flows(sh, 300, 94, (r) => {
    const px = [-8, -3, 2][Math.floor(r() * 3)];
    return [[px + 0.4, 0.2, -7.1], [px + 2.2, 0.2, -11.4]];
  }, [1.6, 0.8, 0.1]);
  const rabbit = new GlowPoints(12, sh);
  sc.follow.plane = V();
  sc.group.add(plane.group, sweep, radarRing, people, runway, bags, rabbit);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    // take-off roll, rotation and climb-out
    const u = cycle(local, 0.45, 6.2);
    const s = u < 0 ? 0 : clamp01((u * 6.2) / 3.9);
    const x = -15 + 34 * Math.pow(s, 1.9);
    const y = x > 3 ? 0.12 * Math.pow(x - 3, 1.45) : 0;
    plane.group.position.set(x, y - 0.3, rz);
    plane.group.rotation.y = Math.PI / 2;
    plane.body.rotation.x = -clamp01((x - 2) / 4) * 0.2;
    plane.set(vis * fadeIO(s, 0.06) * span(local, [0.45, 0.7]));
    sc.follow.plane.set(x, y + 1.9, rz);

    sweep.rotation.z = -t * 2.2;
    sweep.material.opacity = 0.16 * vis * span(local, [0.9, 1.2]);
    sweep.visible = vis > 0;
    radarRing.visible = vis > 0;
    radarRing.material.opacity = 0.3 * vis * span(local, [0.9, 1.2]);
    flowOn(people, span(local, [0.9, 1.3]) * vis);
    flowOn(runway, span(local, [1.1, 1.5]) * vis);
    flowOn(bags, span(local, [1.0, 1.4]) * vis);
    const lit = Math.floor(t * 14) % 16;
    for (let i = 0; i < 12; i++) rabbit.set(i, V(-25.5 + i * 0.45, 0.1, rz), [1.5, 1.5, 1.7], i === lit ? 0.5 : 0.12);
    rabbit.commit();
    rabbit.material.uniforms.uOpacity.value = vis * span(local, [0.9, 1.2]);
    rabbit.visible = vis > 0;
  };
  return sc;
}

// ================================================================ 04 · Smart Campus (industrial park)

function campus(ctx) {
  const { sh } = ctx;
  const sc = scene(ctx, {
    shape: parkShape, top: 5.2, origin: [0, 0.2, 2], arc: 2.2,
    cam: [[[9, 11, 18], [0, 0.6, -0.8]], [[-8.5, 10.5, 17.5], [0, 0.6, -0.8]]],
  });
  const [fx0, fx1, fz0, fz1] = PARK.fence;
  const P = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0.02, z)), false, 'centripetal');
  // three trucks: inbound to shed A's dock, outbound to the gate, and a through run
  const routes = [
    { curve: P([[0.3, 13], [0.3, 6], [0.3, 0.3], [-0.7, -1.8], [-3.5, -1.8], [-6.0, -1.8]]), start: 0.3, dur: 4.2, period: 7.5, stay: true },
    { curve: P([[7.5, -1.8], [3.0, -1.8], [0.9, -1.75], [-0.3, -0.3], [-0.3, 6], [-0.3, 13]]), start: 0.7, dur: 4.6, period: 7.5 },
    { curve: P([[-15, -1.2], [0, -1.2], [15, -1.2]]), start: 1.4, dur: 5.2, period: 7.5 },
  ].map((rt, i) => ({ ...rt, m: mover(ctx, truckModel, { dots: 650, seed: 701 + i }) }));
  const boom = mover(ctx, (b) => {
    b.line([0, 0, 0], [2.5, 0, 0], PAL.steelHi, 1.2);
    for (let x = 0.3; x < 2.5; x += 0.5) b.spot([x, 0, 0], x % 1 < 0.5 ? PAL.accent : PAL.white, 4, 0.03);
  }, { dots: 120, seed: 704 });
  boom.group.position.set(-1.3, 0.92, fz1);
  const docks = new GlowPoints(PARK.docks.length, sh);
  const dockState = PARK.docks.map((_, i) => (i * 7) % 5 < 2);
  const target = PARK.docks.findIndex((x) => Math.abs(x + 6.0) < 0.01);
  // rooftop solar feeding the substation
  const [ux, uz] = PARK.sub;
  const solar = [[-6.6, 3.1, -5.6], [6.6, 3.1, -5.6], [-8.2, 2.9, 4.8]].map((p, k) => arc(sh, p, [ux, 1.4, uz], 1.0, GOLD, [1.0 + k * 0.15, 1.7 + k * 0.15]));
  const r = rng(705);
  const shimmer = pulses(sh, [...PARK.sheds, PARK.shedC].flatMap(([x, z, sx, sy, sz]) =>
    Array.from({ length: 7 }, () => ({ p: V(x + (r() - 0.5) * (sx - 1), sy + 0.25, z + (r() < 0.5 ? -1 : 1) * (0.5 + r() * (sz / 2 - 0.9))), c: GOLD, s: 0.2 }))), 5);
  // AI perimeter patrol running the fence line, with corner camera pings
  const per = 2 * (fx1 - fx0 + fz1 - fz0);
  const onFence = (s, out) => {
    let d = (((s % 1) + 1) % 1) * per;
    const w = fx1 - fx0, h = fz1 - fz0;
    if (d < w) return out.set(fx0 + d, 0.75, fz0);
    if ((d -= w) < h) return out.set(fx1, 0.75, fz0 + d);
    if ((d -= h) < w) return out.set(fx1 - d, 0.75, fz1);
    return out.set(fx0, 0.75, fz1 - (d - w));
  };
  const patrol = trail(sh, 26, [1.8, 0.45, 0.06], 0.42);
  const cams = [[fx0, fz0], [fx1, fz0], [fx0, fz1], [fx1, fz1]].map(([x, z]) => {
    const m = ping(ORANGE, 0.35, 0.44);
    m.position.set(x, 0.05, z);
    return m;
  });
  const [ox, oz, osx, osy, osz] = PARK.office;
  const win = [];
  for (let k = 0; k < 16; k++) win.push({ p: V(ox + (r() - 0.5) * (osx - 0.4), 0.5 + r() * (osy - 0.8), oz + osz / 2 + 0.05), c: r() < 0.25 ? ORANGE : CYAN, s: 0.24 });
  const office = pulses(sh, win, 2.2);
  sc.follow.truck = V();
  sc.group.add(...routes.map((rt) => rt.m.group), boom.group, docks, ...solar.map((s) => s.mesh), shimmer.pts, patrol.pts, ...cams, office.pts);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    let lift = 0, arrived = 0;
    routes.forEach((rt, i) => {
      const u = cycle(local, rt.start, rt.period);
      const p = u < 0 ? 0 : clamp01((u * rt.period) / rt.dur);
      const k = rt.stay ? ease.inOut(p) : p;
      ride(rt.m, rt.curve, k);
      const fade = u < 0 ? 0 : rt.stay ? clamp01(p / 0.05) * clamp01((1 - u) / 0.05) : fadeIO(p, 0.06);
      rt.m.set(vis * fade * span(local, [0.3, 0.6]));
      const pos = rt.m.group.position;
      if (Math.abs(pos.x) < 1.6) lift = Math.max(lift, smooth(clamp01(1 - Math.abs(pos.z - fz1) / 2.8)) * (fade > 0 ? 1 : 0));
      if (i === 0) {
        arrived = p;
        sc.follow.truck.set(pos.x, 1.9, pos.z);
      }
    });
    boom.group.rotation.z = lift * 1.35;
    boom.set(vis * span(local, [0.6, 1.0]));

    PARK.docks.forEach((x, i) => {
      let busy = dockState[i];
      if (i === target) busy = arrived > 0.97 || (arrived > 0.6 && Math.sin(t * 14) > 0);
      docks.set(i, V(x, 1.62, -3.45), busy ? ORANGE : GREEN, busy ? 0.26 : 0.2);
    });
    docks.commit();
    docks.material.uniforms.uOpacity.value = span(local, [0.9, 1.2]) * vis;
    docks.visible = vis > 0;
    drawArcs(solar, local, vis, 0.45);
    shimmer.update(span(local, [1.0, 1.4]) * vis);
    const s0 = t * 0.075;
    patrol.update((i) => onFence(s0 - i * 0.0028, V()), span(local, [0.9, 1.3]) * vis);
    cams.forEach((m, i) => ripple(m, t + i * 0.4, 1.8, span(local, [1.0, 1.3]) * vis, 2.2));
    office.update(span(local, [1.0, 1.4]) * vis);
  };
  return sc;
}

// ================================================================ 05 · Mall Management System

function mall(ctx) {
  const { sh } = ctx;
  const { fh, floors, walk, shop, out, lift, esc, parking } = MALL;
  const sc = scene(ctx, {
    shape: mallShape, top: 7.6, origin: [0, 0.2, 5.5], arc: 2.0,
    cam: [[[9.5, 11.5, 19.5], [0, 2.0, 1.2]], [[-9.5, 11, 19], [0, 2.0, 1.2]]],
  });
  const E = (rx, rz, a, y) => [Math.cos(a) * rx, y, Math.sin(a) * rz];
  const shoppers = flows(sh, 1100, 801, (r) => {
    const f = Math.floor(r() * floors), a = r() * Math.PI * 2, d = (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.3), k = 0.9 + r() * 0.2;
    return [E(walk[0] * k, walk[1] * k, a, f * fh + 0.2), E(walk[0] * k, walk[1] * k, a + d, f * fh + 0.2)];
  }, WARM);
  const riders = flows(sh, 380, 802, (r, i) => {
    const [x0, y0, z0, x1, y1, z1] = esc[i % esc.length];
    const a = [x0, y0 + 0.3, z0], b = [x1, y1 + 0.3, z1];
    return (i % esc.length) % 2 ? [b, a] : [a, b];
  }, CYAN);
  const cars = flows(sh, 80, 803, (r) => [[10.5, 0.15, 10.4], [parking.x[0] + r() * (parking.x[1] - parking.x[0]), 0.15, parking.z[Math.floor(r() * 2)]]], WARM);
  const [lx, lz] = lift;
  const car = mover(ctx, (b) => {
    b.box(0, 0, 0, 0.55, 0.75, 0.55, PAL.cyan, 1);
    b.spot([0, 0.38, 0], PAL.white, 12, 0.08);
  }, { dots: 220, seed: 804 });
  const r = rng(805);
  const stores = [];
  for (let f = 0; f < floors; f++) {
    for (let k = 0; k < 18; k++) {
      const a = ((k + 0.5) / 18) * Math.PI * 2 + 0.09;
      const v = r();
      stores.push({ p: V(...E(shop[0] - 0.15, shop[1] - 0.12, a, f * fh + 0.75)), c: v < 0.25 ? ORANGE : v < 0.5 ? AMBER : CYAN, s: 0.26 + r() * 0.22 });
    }
  }
  const heat = pulses(sh, stores, 2);
  const bays = [];
  for (const z of parking.z) for (let x = parking.x[0] + parking.step / 2; x < parking.x[1]; x += parking.step) bays.push({ p: V(x, 0.12, z), busy: r() < 0.7, at: 1.2 + r() * 4 });
  const lot = new GlowPoints(bays.length, sh);
  const doors = [[0, out[1] + 1.0], [out[0] + 0.2, 0], [-out[0] - 0.2, 0]].map(([x, z]) => {
    const m = ping(CYAN, 0.4, 0.5);
    m.position.set(x, 0.05, z);
    return m;
  });
  sc.follow.lift = V();
  sc.group.add(shoppers, riders, cars, car.group, heat.pts, lot, ...doors);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    flowOn(shoppers, span(local, [0.9, 1.3]) * vis);
    flowOn(riders, span(local, [1.0, 1.4]) * vis);
    flowOn(cars, span(local, [1.1, 1.5]) * vis * 0.8);
    const lu = Math.max(0, cycle(local, 0.6, 5));
    const [ly] = keys([[0, 0.05], [0.28, 2 * fh + 0.05], [0.45, 2 * fh + 0.05], [0.65, fh + 0.05], [0.8, fh + 0.05], [1, 0.05]], lu);
    car.group.position.set(lx, ly, lz);
    car.set(vis * span(local, [0.6, 0.9]));
    sc.follow.lift.set(lx, ly + 0.9, lz);
    heat.update(span(local, [1.0, 1.4]) * vis * 0.8);
    bays.forEach((b, i) => {
      const busy = b.busy || local > b.at;
      lot.set(i, b.p, busy ? RED : GREEN, busy ? 0.16 : 0.2 + (local > b.at - 0.4 && local < b.at ? 0.12 * Math.sin(t * 20) : 0));
    });
    lot.commit();
    lot.material.uniforms.uOpacity.value = span(local, [0.9, 1.2]) * vis;
    lot.visible = vis > 0;
    doors.forEach((m, i) => ripple(m, t + i * 0.5, 1.5, span(local, [1.0, 1.3]) * vis, 2.0));
  };
  return sc;
}

// ================================================================ 06 · Smart Food Manufacturing

function food(ctx) {
  const { sh } = ctx;
  const F = FOOD;
  const sc = scene(ctx, {
    shape: foodShape, top: 6.2, origin: [-6.6, 0.5, 0], arc: 2.0,
    cam: [[[5.5, 8.6, 18.5], [0.4, 1.5, 0]], [[-4.5, 8.4, 18.5], [0.4, 1.5, 0]]],
  });
  const by = F.belt + 0.1;
  const lane = (r) => (r() - 0.5) * 0.4;
  const dough = flows(sh, 160, 901, (r) => { const z = lane(r); return [[-5.4, by, z], [F.oven[0], by, z]]; }, [1.3, 1.4, 1.5]);
  const baking = flows(sh, 560, 902, (r) => { const z = lane(r); return [[F.oven[0], by, z], [F.oven[1], by, z]]; }, [1.8, 0.5, 0.05]);
  const baked = flows(sh, 160, 903, (r) => { const z = lane(r); return [[F.oven[1], by, z], [7.3, by, z]]; }, [1.7, 1.0, 0.25]);
  const cool = flows(sh, 620, 904, (r) => {
    const u = r() * 0.97, a = spiralPoint(u), b = spiralPoint(u + 0.03);
    return [[a[0], a[1] + 0.1, a[2]], [b[0], b[1] + 0.1, b[2]]];
  }, ICE);
  const packed = flows(sh, 150, 905, (r) => { const z = lane(r) * 0.7; return [[11.1, by, z], [F.pack - 0.8, by, z]]; }, [1.4, 1.25, 0.9]);
  // oven burner zones, exhaust shimmer and the live bake profile drawn above the oven
  const [ox0, ox1] = F.oven, zl = (ox1 - ox0) / F.zones, temps = [0.55, 0.9, 1.0, 0.7];
  const zones = pulses(sh, temps.flatMap((k, i) => [-0.35, 0, 0.35].map((z) => ({ p: V(ox0 + (i + 0.5) * zl, 1.3, z), c: [1.8, 0.25 + 0.6 * (1 - k), 0.03], s: 0.5 + 0.3 * k }))), 7);
  const fumes = flows(sh, 160, 906, (r, i) => {
    const x = ox0 + ((i % F.zones) + 0.5) * zl;
    return [[x, 3.0, -0.25], [x + 0.2 + r() * 0.3, 4.1 + r() * 0.4, -0.25]];
  }, [1.4, 0.4, 0.05]);
  const prof = (u) => 0.25 + 0.75 * smooth(clamp01(u / 0.35)) - 0.3 * smooth(clamp01((u - 0.72) / 0.28));
  const curvePts = Array.from({ length: 25 }, (_, k) => V(lerp(ox0, ox1, k / 24), 3.7 + 1.1 * prof(k / 24), 0));
  const profile = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 96, 0.03, 5, false), beamMaterial(sh, ORANGE));
  const dropPos = [];
  for (let i = 0; i < F.zones; i++) {
    const x = ox0 + (i + 0.5) * zl;
    dropPos.push(x, 2.05, 0, x, 3.7 + 1.1 * prof((i + 0.5) / F.zones), 0);
  }
  const dropG = new THREE.BufferGeometry();
  dropG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dropPos), 3));
  const drops = new THREE.LineSegments(dropG, new THREE.LineBasicMaterial({ color: HDR(0.9, 0.25, 0.05), ...ADD }));
  // mixer agitators, silo levels, QC camera and the palletiser arm
  const agitators = F.mixers.map(([x, z], i) => {
    const m = mover(ctx, (b) => {
      b.line([0, -0.65, 0], [0, 0.85, 0], PAL.steelHi, 1);
      for (const y of [-0.45, 0.15]) {
        b.line([-0.6, y, 0], [0.6, y, 0], PAL.cyan, 1);
        b.line([0, y, -0.6], [0, y, 0.6], PAL.cyan, 1);
      }
    }, { dots: 160, seed: 907 + i });
    m.group.position.set(x, 1.45, z);
    return m;
  });
  const [sy0, sy1] = F.siloY, levels = [0.82, 0.55, 0.68];
  const silos = F.silos.map((x, i) => {
    const m = mover(ctx, (b) => {
      b.ring(0, 0, 0, 0.6, 20, PAL.cyan, 1);
      b.ring(0, -0.08, 0, 0.6, 20, PAL.cyanDim, 0.5);
    }, { dots: 140, seed: 910 + i });
    m.group.position.set(x, 0, F.siloZ);
    return m;
  });
  const qc = pulses(sh, [{ p: V(F.qc, 1.85, 0), c: CYAN, s: 0.55 }, { p: V(F.pack + 0.6, 1.3, 0.7), c: GREEN, s: 0.25 }], 6);
  const reject = new GlowPoints(1, sh);
  const [px, pz] = F.pallet;
  const arm = mover(ctx, (b) => {
    b.line([0, 0, 0], [0, 1.3, 0], PAL.steelHi, 1.1);
    b.line([0, 1.3, 0], [0.95, 1.55, 0], PAL.steelHi, 1.1);
    b.line([0.95, 1.55, 0], [1.05, 0.95, 0], PAL.steelHi, 0.9);
    b.spot([0, 1.3, 0], PAL.cyan, 10, 0.06);
    b.spot([1.05, 0.95, 0], PAL.accent, 8, 0.05);
  }, { dots: 200, seed: 913 });
  arm.group.position.set(px, 0.45, pz - 1.2);
  sc.group.add(dough, baking, baked, cool, packed, zones.pts, fumes, profile, drops, ...agitators.map((m) => m.group), ...silos.map((m) => m.group), qc.pts, reject, arm.group);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    const on = (a) => span(local, [a, a + 0.4]) * vis;
    flowOn(dough, on(0.9));
    flowOn(baking, on(1.0));
    flowOn(baked, on(1.1));
    flowOn(cool, on(1.2));
    flowOn(packed, on(1.3));
    zones.update(on(0.8) * (0.85 + 0.15 * Math.sin(t * 11)));
    flowOn(fumes, on(1.0) * 0.5);
    profile.material.uniforms.uDraw.value = ease.out(span(local, [1.0, 1.9]));
    profile.material.uniforms.uOpacity.value = vis;
    profile.visible = vis > 0;
    drops.material.opacity = 0.5 * on(1.6);
    drops.visible = vis > 0;
    agitators.forEach((m, i) => {
      m.group.rotation.y = t * (3.5 + i);
      m.set(on(0.7));
    });
    silos.forEach((m, i) => {
      m.group.position.y = sy0 + (sy1 - sy0) * Math.max(0.1, levels[i] - 0.025 * local);
      m.set(on(0.8));
    });
    qc.update(on(1.0));
    const rj = (t % 2.6) / 2.6;
    reject.set(0, V(F.qc + 0.4, by + 0.1, 0.1), RED, rj < 0.14 ? 0.5 : 0);
    reject.commit();
    reject.material.uniforms.uOpacity.value = on(1.2);
    reject.visible = vis > 0;
    arm.group.rotation.y = Math.sin(t * 1.6) * 1.2 - 0.4;
    arm.set(on(0.7));
  };
  return sc;
}

// ================================================================ 07 · Cold Storage Management System

function cold(ctx) {
  const { sh } = ctx;
  const C = COLD;
  const sc = scene(ctx, {
    shape: coldShape, top: 5.6, origin: [-2, 0.3, 2], arc: 2.0,
    cam: [[[8.5, 9.5, 16.5], [-1.0, 1.5, -0.2]], [[-8.5, 9.2, 16], [-1.0, 1.5, -0.2]]],
  });
  const air = flows(sh, 1300, 1001, (r, i) => {
    const [ex, ez] = C.evaps[i % C.evaps.length];
    const x = ex + (r() - 0.5) * 1.4;
    return [[x, 3.7, ez + 0.65], [x + (r() - 0.5) * 1.2, 0.4 + r() * 1.6, C.rackZ[1] + 0.6 + r() * 0.6]];
  }, ICE);
  const r = rng(1002);
  const frost = new GlowPoints(48, sh);
  const flakes = Array.from({ length: 48 }, () => ({ p: V(-10.8 + r() * 6.6, 0.3 + r() * 3.8, -5 + r() * 6.4), ph: r() * 6.28 }));
  const sensors = pulses(sh, C.racks.flatMap((x) => [1.0, 1.95, 2.9].map((y) => ({ p: V(x, y + 0.5, C.rackZ[1] + 0.08), c: x < C.walls[0] ? [0.35, 0.65, 1.9] : CYAN, s: 0.18 }))), 3);
  // dock door 2 is left open: warm air floods in until the AI closes it
  const door = mover(ctx, (b) => {
    b.box(0, 0, 0, 1.18, 1.86, 0.05, PAL.ice, 0.9);
    for (let y = 0.3; y < 1.8; y += 0.3) b.line([-0.59, y, 0.03], [0.59, y, 0.03], PAL.iceDim, 0.6);
  }, { dots: 220, seed: 1003 });
  const truck = mover(ctx, (b) => truckModel(b, true), { dots: 800, seed: 1004 });
  const forkPath = new THREE.CatmullRomCurve3([[4.6, 2.4], [2.2, 2.4], [0.4, 2.35], [-0.2, 1.5], [-0.2, -1.4]].map(([x, z]) => V(x, 0.02, z)), false, 'centripetal');
  const fork = mover(ctx, forkliftModel, { dots: 520, seed: 1005 });
  const fans = C.condensers.flatMap(([cx, cz], i) => [-0.6, 0.6].map((dx, j) => {
    const m = mover(ctx, (b) => {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        b.line([0, 0, 0], [Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4], PAL.ice, 1);
      }
      b.spot([0, 0, 0], PAL.ice, 4, 0.04);
    }, { dots: 60, seed: 1010 + i * 2 + j });
    m.group.position.set(cx + dx, C.H + 0.74, cz);
    return m;
  }));
  const [px, pz] = C.plant;
  const plant = pulses(sh, [-1, 0, 1].map((dx) => ({ p: V(px + dx, 1.6, pz + 0.36), c: GREEN, s: 0.26 })), 5);
  const heatAt = [new THREE.Vector4(4.8, 1.1, 2.6, 1.6), new THREE.Vector4(1.0, 1.0, 1.9, 1.15), new THREE.Vector4(0, -99, 0, 1)];
  const doorX = C.docks[1], baySpot = C.docks[2];
  sc.follow.truck = V();
  sc.group.add(air, frost, sensors.pts, door.group, truck.group, fork.group, ...fans.map((m) => m.group), plant.pts);

  sc.props = (local, vis) => {
    const t = sh.uTime.value;
    flowOn(air, span(local, [0.9, 1.3]) * vis * 0.5);
    flakes.forEach((f, i) => frost.set(i, f.p, [1.0, 1.4, 1.9], 0.1 + 0.08 * Math.max(0, Math.sin(t * 3 + f.ph))));
    frost.commit();
    frost.material.uniforms.uOpacity.value = span(local, [1.0, 1.4]) * vis;
    frost.visible = vis > 0;
    sensors.update(span(local, [1.0, 1.3]) * vis);

    const open = span(local, [0.55, 0.95]) * (1 - span(local, [1.95, 2.3]));
    door.group.position.set(doorX, 0.02 + open * 1.72, C.z1 + 0.03);
    door.set(vis * span(local, [0.3, 0.6]));
    heatAt.forEach((v, i) => sh.uHeat.value[i].copy(v));
    sh.uHeatOn.value = span(local, [0.8, 1.35]) * (1 - 0.6 * span(local, [2.9, 3.6])) * vis;
    sh.uScanX.value = local > 2.25 ? 99 : -99;
    sh.uScanOn.value = 0;

    const tz = lerp(12.5, C.z1 + 2.15, ease.out(span(local, [0.4, 3.0])));
    truck.group.position.set(baySpot, 0.02, tz);
    truck.set(vis * span(local, [0.4, 0.8]));
    sc.follow.truck.set(baySpot, 1.8, tz);
    const fu = cycle(local, 0.8, 6.0);
    const fp = fu < 0 ? 0 : ease.inOut(clamp01((fu * 6.0) / 3.8));
    ride(fork, forkPath, fp);
    fork.set(vis * fadeIO(fu, 0.05));
    fans.forEach((m, i) => {
      m.group.rotation.y = t * (8 + i * 0.7);
      m.set(vis * span(local, [0.7, 1.0]));
    });
    plant.update(span(local, [1.0, 1.3]) * vis);
  };
  sc.reset = () => {
    sh.uHeatOn.value = 0;
    sh.uScanOn.value = 0;
    sh.uScanX.value = -99;
  };
  return sc;
}

// ================================================================ 08 · DCMesh data center

function dataCenter(ctx) {
  const { sh } = ctx;
  const sc = scene(ctx, {
    shape: dataCenterShape, top: 4.2, origin: [-4.2, 0.2, 1.8], arc: 1.4,
    cam: [[[7.5, 5.5, 13], [0, 1.6, -0.3]], [[-5, 4.8, 11.5], [0.4, 1.6, -0.3]]],
  });
  const SCAN = [-7.6, 7.6], scan = [1.35, 2.15];
  const heatAt = DC_HOT.map((h) => {
    const ys = h.units.map(unitY);
    return new THREE.Vector4(rackX(h.rack), (Math.min(...ys) + Math.max(...ys)) / 2, rackFront(h.row) - 0.2, 0.75);
  });
  const scanner = new THREE.Mesh(new THREE.PlaneGeometry(DC.rows[0] - DC.rows[1] + DC.D + 1.2, 4.2), scannerMaterial(sh));
  scanner.rotation.y = Math.PI / 2;
  scanner.position.set(0, 2.1, (DC.rows[0] + DC.rows[1]) / 2);
  const nodes = [];
  for (const h of DC_HOT) for (const u of h.units) nodes.push(V(rackX(h.rack) + DC.W / 2 - 0.2, unitY(u), rackFront(h.row) + 0.06));
  const anomaly = new GlowPoints(nodes.length, sh);
  const cooling = new FlowPoints(coolingFlows(1400), sh, [0.15, 0.8, 1.6]);
  const trays = flows(sh, 520, 1101, (r, i) => {
    const zc = DC.rows[i % 2], y = DC.H + 0.56, a = [-5.2, y, zc + (r() - 0.5) * 0.3], b = [5.2, y, zc + (r() - 0.5) * 0.3];
    return r() < 0.5 ? [a, b] : [b, a];
  }, [1.6, 0.42, 0.04]);
  sc.group.add(scanner, anomaly, cooling, trays);

  sc.props = (local, vis) => {
    heatAt.forEach((v, i) => sh.uHeat.value[i].copy(v));
    sh.uHeatOn.value = span(local, [0.8, 1.1]) * vis;
    sh.uScanX.value = local < scan[0] ? -99 : lerp(SCAN[0], SCAN[1], ease.inOut(span(local, scan)));
    sh.uScanOn.value = clamp01((local - scan[0] + 0.12) / 0.12) * clamp01((scan[1] + 0.12 - local) / 0.12) * vis;
    scanner.visible = sh.uScanOn.value > 0;
    scanner.position.x = sh.uScanX.value;
    scanner.material.uniforms.uOpacity.value = sh.uScanOn.value;
    cooling.material.uniforms.uOpacity.value = span(local, [1.9, 2.3]) * vis;
    flowOn(trays, span(local, [0.9, 1.3]) * vis * 0.4);
    const on = span(local, [0.8, 1.05]) * vis;
    anomaly.visible = on > 0;
    if (on > 0) {
      nodes.forEach((p, i) => {
        const fixed = sh.uScanX.value > p.x;
        anomaly.set(i, p, fixed ? GREEN : RED, fixed ? 0.16 : 0.22 + 0.07 * Math.sin(sh.uTime.value * 16 + i));
      });
      anomaly.commit();
      anomaly.material.uniforms.uOpacity.value = on;
    }
  };
  sc.reset = () => {
    sh.uHeatOn.value = 0;
    sh.uScanOn.value = 0;
    sh.uScanX.value = -99;
  };
  return sc;
}

export function buildScenes(ctx) {
  return [city, port, airport, campus, mall, food, cold, dataCenter].map((f) => f(ctx));
}
