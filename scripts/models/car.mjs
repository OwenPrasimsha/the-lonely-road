// The player's car: a late-70s two-tone saloon, about 4.4 m long, facing +Z.
// CarBody has its origin on the ground between the wheels. CarWheel is centred
// on its hub with the outer face toward +X, and is used four times.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bar, paint, triangles } from './kit.mjs';
import { CAR_LAYOUT } from '../../src/car/layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, r = 0.02, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r);
const { smoothstep, lerp } = THREE.MathUtils;
const { wheelRadius: WR, frontAxle, rearAxle, wheelX } = CAR_LAYOUT;

const TEAL = new THREE.Color(0x17807d);
const CREAM = new THREE.Color(0xefe2c6);
const DUST = new THREE.Color(0xb98a62);

const FRONT = 2.12;
const REAR = -2.18;
const EDGE = 0.07; // rounding of the nose, tail and shoulders
const ARCH = WR + 0.065;
const SILL = 0.24;

/** Smooth curve through [z, value] pairs, sorted by z. */
const profile = (pts) => (z) => {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (z <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], smoothstep(z, pts[i - 1][0], pts[i][0]));
  return pts.at(-1)[1];
};
const shoulderY = profile([[REAR, 0.86], [-1.3, 0.905], [0.8, 0.9], [FRONT, 0.8]]);
const halfW = (z) => 0.885 * (1 - 0.085 * Math.abs(z / 2.15) ** 3.5);
const nearestAxle = (z) => (z > 0 ? frontAxle : rearAxle);

/** Body side: bulges at hip height, flares around the wheel arches. */
function sideX(z, y) {
  const t = (y - 0.58) / 0.4;
  const d = Math.hypot(z - nearestAxle(z), y - WR);
  return halfW(z) * (1 - 0.06 * t * t) + 0.022 * (1 - smoothstep(d, ARCH, ARCH + 0.16));
}
const topY = (x, z) => {
  const edge = sideX(z, shoulderY(z)) - EDGE;
  return shoulderY(z) + 0.04 * (1 - Math.min(1, Math.abs(x) / edge) ** 2);
};

/** Surface from rows of points; keep(i, j) selects cells. */
function grid(rows, keep = () => true) {
  const m = rows[0].length;
  const idx = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      if (!keep(i, j)) continue;
      const a = i * m + j;
      idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
    }
  const geo = new THREE.BufferGeometry().setFromPoints(rows.flat());
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(rows.flat().flatMap((p) => [p.z, p.y + p.x]), 2));
  // normals come from the full surface so neighbouring materials shade as one panel
  const all = [];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      all.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
    }
  geo.setIndex(all);
  geo.computeVertexNormals();
  geo.setIndex(idx);
  return geo;
}

/** Desert dust settles on the lower panels. */
const dusty = (base) => (p) => base.clone().lerp(DUST, 0.28 * (1 - smoothstep(p.y, 0.22, 0.48)));

// -------------------------------------------------------------------- body

function section(z, inset) {
  const axle = nearestAxle(z);
  const dz = z - axle;
  let low = SILL + 0.05 * smoothstep(Math.abs(z), 1.8, 2.15) + inset;
  if (Math.abs(dz) <= ARCH) low = Math.max(low, WR + Math.sqrt(ARCH * ARCH - dz * dz));
  const shoulder = shoulderY(z) - inset;
  const right = [];
  for (let i = 0; i <= 14; i++) {
    const y = lerp(low, shoulder - EDGE, i / 14);
    right.push([sideX(z, y) - inset, y]);
  }
  const ex = sideX(z, shoulder - EDGE) - inset - EDGE;
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    right.push([ex + EDGE * Math.cos(a), shoulder - EDGE + EDGE * Math.sin(a)]);
  }
  for (let i = 1; i <= 8; i++) {
    const x = ex * (1 - i / 8);
    right.push([x, shoulder + 0.04 * (1 - (x / ex) ** 2)]);
  }
  return [...right.map(([x, y]) => V(-x, y, z)), ...right.slice(0, -1).reverse().map(([x, y]) => V(x, y, z))];
}

function shell() {
  const stations = [];
  for (let i = 0; i <= 7; i++) {
    const a = (i / 7) * (Math.PI / 2);
    const inset = EDGE * (1 - Math.sin(a));
    stations.push([REAR + EDGE - EDGE * Math.cos(a), inset], [FRONT - EDGE + EDGE * Math.cos(a), inset]);
  }
  for (let z = REAR + EDGE + 0.05; z < FRONT - EDGE - 0.03; z += 0.05)
    if (Math.abs(z - nearestAxle(z)) > ARCH + 0.01) stations.push([z, 0]);
  for (const axle of [frontAxle, rearAxle]) {
    for (let i = 0; i <= 28; i++) stations.push([axle + ARCH * 0.99999 * Math.cos((i / 28) * Math.PI), 0]);
    stations.push([axle - ARCH - 0.0005, 0], [axle + ARCH + 0.0005, 0]);
  }
  stations.sort((a, b) => a[0] - b[0]);
  const rows = stations.map(([z, inset]) => section(z, inset));
  const cap = (row, front) => {
    const n = row.length;
    const pairs = [];
    for (let i = 0; i <= (n - 1) / 2; i++) pairs.push(front ? [row[n - 1 - i], row[i]] : [row[i], row[n - 1 - i]]);
    return grid(pairs);
  };
  return [grid(rows), cap(rows[0], false), cap(rows.at(-1), true)].map((g) => paint(g, dusty(TEAL)));
}

// -------------------------------------------------------------- greenhouse

const BELT = 0.89;
const ROOF = 1.335;
const RIM = 0.014;
/** Column layout of each side: [fraction, material of the cell that follows]. */
const pane = (from, to, n) => [
  [from, 'Chrome'],
  ...Array.from({ length: n }, (_, i) => [lerp(from + RIM, to - RIM, i / n), 'Glass']),
  [to - RIM, 'Chrome'],
  [to, 'Paint'],
];
const SCREEN = [[0, 'Paint'], ...pane(0.03, 0.97, 14)];
const DOORS = [[0, 'Paint'], ...pane(0.04, 0.49, 6), ...pane(0.53, 0.83, 5)];
const mirrored = (cols) => [[0, cols.at(-1)[1]], ...cols.slice(1).map(([f], i) => [1 - f, cols[i][1]]).reverse()];

function ring(v) {
  const zf = lerp(0.9, 0.2, v);
  const zr = lerp(-1.46, -0.84, v);
  const hx = lerp(0.775, 0.605, v) + 0.018 * Math.sin(Math.PI * v);
  const y = lerp(BELT, ROOF, v);
  const c = 0.1;
  const pts = [];
  const mats = [];
  const side = (cols, at) => cols.forEach(([f, m]) => { if (f < 1) { pts.push(at(f)); mats.push(m); } });
  const corner = (a, k, b) => {
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      pts.push(a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(k, 2 * t * (1 - t)).addScaledVector(b, t * t));
      mats.push('Paint');
    }
  };
  const bowF = (f) => 0.07 * (1 - (2 * f - 1) ** 2);
  const w = hx - c;
  side(SCREEN, (f) => V(lerp(-w, w, f), y, zf + bowF(f)));
  corner(V(w, y, zf), V(hx, y, zf), V(hx, y, zf - c));
  side(DOORS, (f) => V(hx, y, lerp(zf - c, zr + c, f)));
  corner(V(hx, y, zr + c), V(hx, y, zr), V(w, y, zr));
  side(SCREEN, (f) => V(lerp(w, -w, f), y, zr - bowF(f) * 0.7));
  corner(V(-w, y, zr), V(-hx, y, zr), V(-hx, y, zr + c));
  side(mirrored(DOORS), (f) => V(-hx, y, lerp(zr + c, zf - c, f)));
  corner(V(-hx, y, zf - c), V(-hx, y, zf), V(-w, y, zf));
  pts.push(pts[0].clone());
  return { pts, mats };
}

function greenhouse() {
  const levels = [0, 0.09, 0.115, ...Array.from({ length: 7 }, (_, i) => lerp(0.115, 0.885, (i + 1) / 7)), 0.91, 1];
  const last = levels.length - 2;
  const rings = levels.map(ring);
  const { mats } = rings[0];
  const materialAt = (i, j) => {
    if (i === 0 || i === last || mats[j] === 'Paint') return 'Paint';
    return i === 1 || i === last - 1 ? 'Chrome' : mats[j];
  };
  // rows run upward and columns run around, so swap them to face outward
  const cols = rings[0].pts.map((_, j) => rings.map((r) => r.pts[j]));
  const part = (m) => grid(cols, (j, i) => materialAt(i, j) === m);

  const top = rings.at(-1).pts;
  const mid = V(0, ROOF, -0.32);
  const roofRows = [];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    roofRows.push([1 - 0.08 * (1 - Math.cos(a)), 0.042 * Math.sin(a)]);
  }
  for (let i = 1; i <= 8; i++) {
    const k = 0.92 * (1 - i / 8);
    roofRows.push([k, 0.042 + 0.03 * (1 - (k / 0.92) ** 2)]);
  }
  const roof = grid(top.map((p) => roofRows.map(([k, h]) => p.clone().sub(mid).multiplyScalar(k).add(mid).setY(ROOF + h))));
  return { Paint: [part('Paint'), roof].map((g) => paint(g, CREAM.getHex())), Glass: [part('Glass')], Chrome: [part('Chrome')] };
}

// ----------------------------------------------------------------- details

/** Thin flat ribbon along points lying on a surface with the given normal. */
function ribbon(points, normal, width) {
  const tris = [];
  const edge = points.map((p, i) => {
    const dir = points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
    const side = dir.cross(normal).normalize().multiplyScalar(width / 2);
    return [p.clone().sub(side), p.clone().add(side)];
  });
  for (let i = 1; i < edge.length; i++) {
    const [[a, b], [c, d]] = [edge[i - 1], edge[i]];
    tris.push(a, b, c, b, d, c);
  }
  return triangles(tris, 0xffffff);
}
const along = (pts, n, map) =>
  pts.slice(1).flatMap((b, k) => Array.from({ length: n }, (_, i) => map(lerp(pts[k][0], b[0], i / n), lerp(pts[k][1], b[1], i / n)))).concat(map(...pts.at(-1)));
/** Lines drawn on both flanks from [z, y] points. */
const onSides = (pts, width, lift = 0.002) =>
  [-1, 1].map((s) => ribbon(along(pts, 10, (z, y) => V(s * (sideX(z, y) + lift), y, z)), V(s, 0, 0), width));
/** Lines drawn on the bonnet and boot from [x, z] points. */
const onTop = (pts, width) => ribbon(along(pts, 12, (x, z) => V(x, topY(x, z) + 0.002, z)), V(0, 1, 0), width);

/** Bar with a rounded profile following a horizontal path. */
function rail(path, height, depth) {
  const curve = new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.2);
  const pts = curve.getPoints(60);
  const n = 16;
  const rows = pts.map((p, i) => {
    const d = pts[Math.min(60, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    const out = V(d.z, 0, -d.x);
    const taper = Math.min(1, 0.35 + Math.min(i, 60 - i) / 3);
    return Array.from({ length: n + 1 }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      const sq = (t) => Math.sign(t) * Math.abs(t) ** 0.6;
      return p.clone().addScaledVector(out, sq(Math.cos(a)) * depth * 0.5 * taper).setY(p.y + sq(Math.sin(a)) * height * 0.5 * taper);
    });
  });
  return grid(rows);
}
const wrapPath = (x, y, z, back) => {
  const s = Math.sign(z);
  return [V(-x, y, s * back), V(-x, y, z - s * 0.2), V(-x * 0.9, y, z - s * 0.05), V(-x * 0.5, y, z), V(0, y, z + s * 0.015),
    V(x * 0.5, y, z), V(x * 0.9, y, z - s * 0.05), V(x, y, z - s * 0.2), V(x, y, s * back)];
};
const disc = (r, h, z, x, y, seg = 28) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2).translate(x, y, z);
const hoop = (r, t, z, x, y) => new THREE.TorusGeometry(r, t, 10, 32).translate(x, y, z);

const GLYPHS = {
  L: ['#..', '#..', '#..', '#..', '###'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#'],
  E: ['###', '#..', '##.', '#..', '###'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
};
/** Number plate; `s` = -1 on the tail (read looking toward +Z), +1 on the nose. */
function plate(s, y, z) {
  const out = { Enamel: [paint(box(0.42, 0.13, 0.014, 0.005).translate(0, y, z), 0xf2ead8)], Rubber: [] };
  const word = [...'LONELY'].map((c) => GLYPHS[c]);
  const cols = word.reduce((n, g) => n + g[0].length + 1, -1);
  let col = 0;
  for (const glyph of word) {
    glyph.forEach((row, r) =>
      [...row].forEach((on, k) => {
        if (on === '#') out.Rubber.push(new THREE.BoxGeometry(0.0148, 0.0165, 0.004).translate(s * (col + k - (cols - 1) / 2) * 0.0145, y + (2 - r) * 0.016, z + s * 0.008));
      }),
    );
    col += glyph[0].length + 1;
  }
  return out;
}

export function carBody() {
  const out = {};
  const add = (parts) => Object.entries(parts).forEach(([m, g]) => (out[m] ??= []).push(...g));
  add({ Paint: shell() });
  add(greenhouse());

  // panel gaps: doors, bonnet, boot, fuel flap
  add({
    Shadow: [
      ...onSides([[0.76, 0.88], [0.78, 0.6], [0.72, 0.3], [-0.2, 0.3], [-0.2, 0.89]], 0.009),
      ...onSides([[-0.2, 0.3], [-0.72, 0.3], [-0.86, 0.5], [-0.98, 0.72], [-1.0, 0.89]], 0.009),
      onTop([[-0.7, 0.98], [-0.66, 1.98], [0.66, 1.98], [0.7, 0.98]], 0.01),
      onTop([[-0.68, -1.6], [-0.66, -2.06], [0.66, -2.06], [0.68, -1.6]], 0.01),
      ribbon(along([[-1.62, 0.7], [-1.62, 0.8], [-1.74, 0.8], [-1.74, 0.7], [-1.62, 0.7]], 4, (z, y) => V(sideX(z, y) + 0.002, y, z)), V(1, 0, 0), 0.007),
    ],
  });

  // chrome: bumpers, side strips, sills, handles, mirrors, arch lips
  const flankStrip = (from, to, y) =>
    [-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
      const z = lerp(from, to, i / 11);
      return V(s * (sideX(z, y) + 0.002), y, z);
    })), 24, 0.011, 8));
  add({
    Chrome: [
      rail(wrapPath(0.9, 0.44, FRONT + 0.09, 1.86), 0.125, 0.06),
      rail(wrapPath(0.9, 0.46, REAR - 0.09, 1.86), 0.125, 0.06),
      ...flankStrip(-0.82, 0.84, 0.575),
      ...flankStrip(-2.0, rearAxle - ARCH - 0.02, 0.575),
      ...flankStrip(frontAxle + ARCH + 0.02, 1.98, 0.575),
      ...[-1, 1].flatMap((s) => [
        ...[0.0, -0.84].map((z) => box(0.028, 0.022, 0.15, 0.01).translate(s * (sideX(z, 0.79) + 0.016), 0.79, z)),
        box(0.06, 0.11, 0.17, 0.028, 3).translate(s * 0.93, 0.99, 0.66),
        bar([s * 0.82, 0.9, 0.7], [s * 0.92, 0.96, 0.67], 0.013),
        ...[frontAxle, rearAxle].map((axle) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => {
          const a = lerp(-0.1, Math.PI + 0.1, i / 24);
          const [z, y] = [axle + Math.cos(a) * ARCH, WR + Math.sin(a) * ARCH];
          return V(s * (sideX(z, y) + 0.001), y, z);
        })), 48, 0.011, 8)),
      ]),
    ],
    Rubber: [
      rail(wrapPath(0.917, 0.44, FRONT + 0.115, 1.9), 0.036, 0.034),
      rail(wrapPath(0.917, 0.46, REAR - 0.115, 1.9), 0.036, 0.034),
      ...[-1, 1].map((s) => box(0.05, 0.09, 1.68, 0.02).translate(s * 0.835, SILL + 0.005, 0.01)),
      ...[-0.1, 0.42].map((x) => bar([x, 0.965, 0.93], [x - 0.34, 1.03, 0.8], 0.008)),
      box(1.25, 0.012, 0.1, 0.005).translate(0, 0.948, 0.97), // cowl vent
    ],
    Mirror: [-1, 1].map((s) => box(0.045, 0.085, 0.006, 0.002, 1).translate(s * 0.93, 0.99, 0.574)),
  });

  // underside and wheel wells
  add({
    Shadow: [
      box(1.1, 0.2, 4.0, 0.04).translate(0, 0.33, -0.02),
      box(1.62, 0.16, 1.66, 0.03).translate(0, 0.3, 0.01),
      ...[-1, 1].flatMap((s) => [frontAxle, rearAxle].flatMap((z) => [
        new THREE.CylinderGeometry(ARCH, ARCH, 0.34, 32, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(s * 0.69, WR, z),
        new THREE.CircleGeometry(ARCH, 32, 0, Math.PI).rotateY(s * Math.PI / 2).translate(s * 0.53, WR, z),
      ])),
    ],
    Steel: [
      new THREE.CylinderGeometry(0.028, 0.028, 0.5, 16).rotateX(Math.PI / 2).translate(0.48, 0.275, REAR + 0.2),
    ],
  });

  // nose: black grille panel, slats, twin round headlights, indicators
  const nose = FRONT + 0.004;
  add({
    Shadow: [box(1.4, 0.2, 0.02, 0.008).translate(0, 0.645, nose), box(0.8, 0.07, 0.02, 0.008).translate(0, 0.335, FRONT - 0.03)],
    Chrome: [
      ...Array.from({ length: 7 }, (_, i) => box(0.6, 0.007, 0.024, 0.003, 1).translate(0, 0.57 + i * 0.025, nose + 0.012)),
      ...[-1, 1].flatMap((s) => [0.6, 0.415].flatMap((x) => [hoop(0.083, 0.011, nose + 0.014, s * x, 0.645), disc(0.08, 0.01, nose + 0.008, s * x, 0.645)])),
      box(1.42, 0.011, 0.03, 0.004, 1).translate(0, 0.748, nose + 0.006),
      box(1.42, 0.011, 0.03, 0.004, 1).translate(0, 0.542, nose + 0.006),
      hoop(0.032, 0.005, nose + 0.032, 0, 0.645),
    ],
    Headlight: [-1, 1].flatMap((s) => [0.6, 0.415].map((x) =>
      new THREE.SphereGeometry(0.1, 24, 8, 0, Math.PI * 2, 0, 0.88).rotateX(Math.PI / 2).scale(1, 1, 0.7).translate(s * x, 0.645, nose - 0.026))),
    Indicator: [-1, 1].map((s) => box(0.16, 0.05, 0.03, 0.01).translate(s * 0.6, 0.345, FRONT - 0.015)),
  });
  add(plate(1, 0.44, FRONT + 0.15));

  // tail: framed clusters with ribbed red lenses, amber and reverse segments
  const tail = REAR - 0.004;
  for (const s of [-1, 1]) {
    const at = (x) => s * x;
    add({
      Chrome: [box(0.4, 0.17, 0.02, 0.01).translate(at(0.515), 0.665, tail)],
      Taillight: [
        ...Array.from({ length: 5 }, (_, i) => box(0.232, 0.0265, 0.024, 0.006, 1).translate(at(0.585), 0.609 + i * 0.028, tail - 0.012)),
      ],
      Indicator: [box(0.07, 0.066, 0.024, 0.008, 1).translate(at(0.425), 0.7, tail - 0.012)],
      Reverse: [box(0.07, 0.066, 0.024, 0.008, 1).translate(at(0.425), 0.63, tail - 0.012)],
    });
  }
  add({
    Shadow: [box(0.56, 0.17, 0.014, 0.006).translate(0, 0.665, tail)],
    Chrome: [box(0.5, 0.016, 0.03, 0.006, 1).translate(0, 0.763, tail - 0.01), disc(0.013, 0.02, tail - 0.01, 0, 0.785, 14)],
  });
  add(plate(-1, 0.66, tail - 0.014));

  // cabin, visible through the glass
  const seat = (x, z, w) => [
    box(w, 0.4, 0.14, 0.05, 3).rotateX(-0.16).translate(x, 0.98, z),
    ...(w > 1 ? [-0.35, 0.35] : [0]).map((o) => box(0.24, 0.12, 0.08, 0.035, 3).translate(x + o, 1.215, z - 0.05)),
  ];
  const wheelRim = new THREE.TorusGeometry(0.17, 0.013, 8, 28).rotateX(0.4).translate(0.34, 1.02, 0.38);
  add({
    Shadow: [box(1.42, 0.03, 2.1, 0.01).translate(0, 0.945, -0.28), box(1.3, 0.1, 0.24, 0.04).translate(0, 0.98, 0.62)],
    Leather: [...seat(0.34, -0.14, 0.48), ...seat(-0.34, -0.14, 0.48), ...seat(0, -0.92, 1.16)],
    Rubber: [wheelRim, bar([0.34, 1.02, 0.38], [0.34, 0.95, 0.56], 0.02), box(0.2, 0.05, 0.02, 0.01).translate(0, 1.27, 0.2)],
  });

  // aerial
  add({ Steel: [bar([-0.74, 0.9, 1.05], [-0.77, 1.62, 0.86], 0.004, 6, 0.002)] });
  return out;
}

/** Tyre with grooved tread, and a five-spoke alloy with bolts and a brake disc behind. */
export function carWheel() {
  const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
  const w = 0.105;
  const tread = [];
  for (const [a, b] of [[-0.08, -0.052], [-0.042, -0.006], [0.006, 0.042], [0.052, 0.08]]) tread.push([WR - 0.009, a - 0.001], [WR, a], [WR, b], [WR - 0.009, b + 0.001]);
  const tyre = lathe([[0.215, -w * 0.8], [0.24, -w], [0.29, -w * 1.02], [0.322, -w * 0.93], ...tread, [0.322, w * 0.93], [0.29, w * 1.02], [0.265, w * 1.04], [0.24, w], [0.215, w * 0.8]]);
  // shoulder blocks give the tread a broken edge
  const blocks = Array.from({ length: 44 }, (_, i) =>
    [-1, 1].map((s) => new THREE.BoxGeometry(0.03, 0.012, 0.03).translate(s * 0.088, WR - 0.0085, 0).rotateX((i / 44) * Math.PI * 2))).flat();
  const alloy = [
    lathe([[0.205, -w * 0.8], [0.19, -0.05], [0.185, 0.05], [0.198, 0.078], [0.216, 0.084], [0.224, 0.078], [0.216, 0.07]]),
    lathe([[0.075, 0.03], [0.075, 0.05], [0.06, 0.062], [0.034, 0.066]], 32),
  ];
  const dark = [lathe([[0.19, -0.03], [0, -0.03]], 32)];
  const steel = [lathe([[0.15, -0.02], [0.15, 0.0], [0.07, 0.0], [0.07, 0.03]], 40)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    for (const o of [-0.15, 0.15])
      alloy.push(box(0.028, 0.15, 0.03, 0.009).rotateZ(-0.1).translate(0.05, 0.128, 0).rotateX(a + o));
    steel.push(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 6).rotateZ(Math.PI / 2).translate(0.064, 0.05, 0).rotateX(a + 0.63));
  }
  const cap = lathe([[0.035, 0.06], [0.034, 0.074], [0.022, 0.08], [0, 0.082]], 24);
  return { Tyre: [tyre, ...blocks], Alloy: alloy, Shadow: dark, Steel: steel, Chrome: [cap] };
}
