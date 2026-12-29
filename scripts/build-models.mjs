// Builds the car and every scenery model as GLBs in src/assets/models, plus the ground texture.
// Run with `npm run models` after editing a shape, colour or material here.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../src/palette.js';
import { carBody, carWheel } from './models/car.mjs';
import { bar, chiselled, createRng, encodePng, move, paint, ribbedStem, spineTuft, surfaceMaps, tileNoise, triangles, writeGlb } from './models/kit.mjs';

const OUT = fileURLToPath(new URL('../src/assets/models/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 1, r);

// ---------------------------------------------------------------- textures
const rockN = tileNoise(1, 5, 9, 6);
const crackN = tileNoise(2, 3, 5, 5);
const pitN = tileNoise(6, 40, 40, 2);
/** Sandstone height: layered grain, sharp cracks, small pits. */
const rockHeight = (u, v) => {
  const crack = Math.min(1, Math.abs(crackN(u, v) - 0.5) * 22);
  return Math.min(1, Math.max(0, (rockN(u, v) - 0.5) * 1.5 + 0.55)) * (0.65 + 0.35 * crack) - Math.max(0, pitN(u, v) - 0.68) * 0.8;
};
const rockMaps = surfaceMaps(rockHeight, { size: 512, dark: 0.45, bump: 5 });

// ground.png: height maps packed for src/world/groundMaterial.js
{
  const N = 512;
  const grain = tileNoise(9, 128, 128, 2);
  const bend = tileNoise(10, 3, 3, 3);
  const mottle = tileNoise(11, 4, 4, 6);
  const rgb = new Uint8Array(N * N * 3);
  const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [u, v] = [x / N, y / N];
      const wave = Math.sin((v * 16 + (bend(u, v) - 0.5) * 7) * Math.PI * 2);
      const strength = 0.35 + 0.65 * bend((u + 0.37) % 1, v);
      rgb.set([byte(0.5 + wave * 0.3 * strength + (grain(u, v) - 0.5) * 0.35), byte(rockHeight(u, v)), byte((mottle(u, v) - 0.5) * 1.6 + 0.5)], (y * N + x) * 3);
    }
  const dir = fileURLToPath(new URL('../src/assets/textures/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + 'ground.png', encodePng(N, rgb));
}
const grainN = tileNoise(3, 24, 2, 3);
const woodMaps = surfaceMaps((u, v) => grainN(u, v), { dark: 0.35, bump: 4 });
const skinN = tileNoise(4, 12, 12, 4);
const skinMaps = surfaceMaps((u, v) => skinN(u, v), { size: 128, dark: 0.75, bump: 1.5 });

// ------------------------------------------------------------------- cacti
const CACTUS = { color: 0x6f9a58, groove: 0x2c4f31 };
const SPINE = 0xe9d9b0;

function flower(at, dir, color, s = 0.1) {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  const cup = new THREE.ConeGeometry(s, s * 1.3, 8, 1, true).rotateX(Math.PI).translate(0, s * 0.6, 0);
  const heart = new THREE.SphereGeometry(s * 0.45, 8, 5).translate(0, s * 0.95, 0);
  return [paint(cup, color), paint(heart, 0xf2b632)].map((g) => g.applyQuaternion(q).translate(at.x, at.y, at.z));
}

function saguaro(height, arms) {
  const stems = [ribbedStem([V(0, -0.3, 0), V(0, height, 0)], { ...CACTUS, radius: 0.36, ribs: 13, rings: 18, base: 0.82 })];
  const bloom = [];
  const crown = (x, y, z, r) => {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + x * 3;
      const dir = V(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6);
      bloom.push(...flower(V(x + Math.cos(a) * r * 0.5, y - r * 0.18, z + Math.sin(a) * r * 0.5), dir, 0xf6efe0, 0.09));
    }
  };
  crown(0, height, 0, 0.36);
  for (const { y, reach, rise, turn, r } of arms) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const at = (d, h) => V(c * d, h, s * d);
    const path = [at(0.15, y), at(reach * 0.65, y + 0.02), at(reach, y + reach * 0.45), at(reach * 1.04, y + rise)];
    stems.push(ribbedStem(path, { ...CACTUS, radius: r, ribs: 10, rings: 16 }));
    const tip = path[3];
    crown(tip.x, tip.y, tip.z, r);
  }
  return {
    Skin: stems.map((s) => s.skin),
    Spines: [triangles(stems.flatMap((s) => s.spines), SPINE)],
    Bloom: bloom,
  };
}

function barrel() {
  const stem = ribbedStem([V(0, -0.15, 0), V(0, 1.1, 0)], {
    color: 0x7d9a4a, groove: 0x34502c, radius: 0.52, ribs: 18, rings: 14, spineStep: 0.13, spine: 0.13, base: 0.8,
  });
  const bloom = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    bloom.push(...flower(V(Math.cos(a) * 0.2, 1.04, Math.sin(a) * 0.2), V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5), 0xe8742a, 0.08));
  }
  return { Skin: [stem.skin], Spines: [triangles(stem.spines, 0xd9a860)], Bloom: bloom };
}

function pricklyPear() {
  const rng = createRng(21);
  const pads = [];
  const spines = [];
  const bloom = [];
  const light = new THREE.Color(0x86a866);
  const dark = new THREE.Color(0x40663f);
  const grow = (origin, yaw, lean, size, depth) => {
    const m = new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, lean, 'YXZ')), V(size, size, size));
    const geo = new THREE.SphereGeometry(1, 18, 12);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setXYZ(i, p.getX(i) * 0.4 * (1 + y * 0.18), (y + 1) * 0.5, p.getZ(i) * 0.09);
    }
    geo.computeVertexNormals();
    paint(geo, (q) => dark.clone().lerp(light, Math.min(1, q.y * 0.9 + 0.15)));
    pads.push(geo.applyMatrix4(m));
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 26) * 0.92;
      const face = i % 2 ? 1 : -1;
      const root = V(Math.cos(a) * r * 0.4, 0.5 + Math.sin(a) * r * 0.5, face * 0.09 * Math.sqrt(1 - r * r)).applyMatrix4(m);
      const out = V(0, 0, face).transformDirection(m);
      spines.push(...spineTuft(root, out, V(1, 0, 0).transformDirection(m), V(0, 1, 0).transformDirection(m), 0.06));
    }
    const rim = (a) => V(Math.sin(a) * 0.42, 0.5 + Math.cos(a) * 0.49, 0).applyMatrix4(m);
    if (depth > 0) {
      for (const a of [-0.6, 0.55]) grow(rim(a), yaw + (rng() - 0.5) * 1.2, lean - a * 0.75, size * (0.72 + rng() * 0.12), depth - 1);
    } else {
      for (const a of [-0.5, 0, 0.5]) {
        const fruit = new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1.6, 1);
        const at = rim(a);
        bloom.push(paint(fruit, 0xb52a55).translate(at.x, at.y + 0.03, at.z));
      }
    }
  };
  grow(V(0, -0.08, 0), 0.2, 0.05, 0.85, 2);
  grow(V(0.28, -0.08, 0.2), 1.4, -0.35, 0.7, 1);
  grow(V(-0.3, -0.08, -0.12), -0.8, 0.4, 0.7, 1);
  return { Skin: pads, Spines: [triangles(spines, SPINE)], Bloom: bloom };
}

function shrub() {
  const rng = createRng(8);
  const twigs = [];
  const leaves = [];
  const branch = (from, dir, len, r, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    twigs.push(paint(bar(from.toArray(), to.toArray(), r, 4, r * 0.6), depth > 1 ? 0x6d5138 : 0x9a7b50));
    if (depth === 0) {
      for (let i = 0; i < 5; i++) {
        const a = rng() * 6.28;
        const side = V(Math.cos(a), rng() - 0.2, Math.sin(a)).normalize();
        const at = from.clone().lerp(to, 0.3 + rng() * 0.7);
        leaves.push(at, at.clone().addScaledVector(side, 0.08).add(V(0, 0.03, 0)), at.clone().addScaledVector(dir, 0.1));
      }
      return;
    }
    for (let i = 0; i < 3; i++) {
      const d = dir.clone().add(V(rng() - 0.5, rng() * 0.35, rng() - 0.5).multiplyScalar(1.3)).normalize();
      branch(to, d, len * (0.65 + rng() * 0.2), r * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + rng();
    branch(V(0, -0.05, 0), V(Math.cos(a) * 0.8, 0.8, Math.sin(a) * 0.8).normalize(), 0.3, 0.018, 2);
  }
  return { Bloom: twigs, Spines: [triangles(leaves, 0xb09a5c)] };
}

// ------------------------------------------------------------------- rocks
const STRATA = [0xa87860, 0xc49a78, 0x8a604e, 0xb68868, 0x9a6c58].map((c) => new THREE.Color(c));
const DUST = new THREE.Color(PALETTE.sandLight);

/** Layered sandstone colours, darker at the foot, sand settled on flat tops. */
function sandstone(geo, seed, band = 0.22, foot = 0) {
  const shift = createRng(seed)() * 5;
  return paint(geo, (p, n) => {
    const y = p.y / band + shift + Math.sin(p.x * 1.7 + p.z * 1.1) * 0.35;
    const i = Math.floor(y);
    const pick = (k) => STRATA[((k % STRATA.length) + STRATA.length) % STRATA.length];
    const c = pick(i).clone().lerp(pick(i + 1), THREE.MathUtils.smoothstep(y - i, 0.7, 1));
    c.lerp(DUST, THREE.MathUtils.smoothstep(n.y, 0.75, 0.98) * 0.55);
    return c.multiplyScalar(0.72 + 0.36 * THREE.MathUtils.smoothstep(p.y, foot - 0.1, foot + 0.7));
  });
}
const stone = (seed, opts, at = {}, band) => sandstone(move(chiselled(seed, opts), at), seed, band);

function rockCluster() {
  return {
    Stone: [
      stone(11, { size: [1.1, 0.8, 0.9] }, { y: 0.24 }),
      stone(12, { size: [0.55, 0.45, 0.6], detail: 4 }, { x: 1.05, y: 0.12, z: 0.35, ry: 1 }),
      stone(13, { size: [0.32, 0.26, 0.3], detail: 3 }, { x: 0.55, y: 0.06, z: 1.0 }),
      stone(14, { size: [0.22, 0.18, 0.2], detail: 2 }, { x: -1.05, y: 0.04, z: 0.6 }),
    ],
  };
}
const boulder = () => ({ Stone: [stone(31, { size: [1.05, 0.95, 0.95], cuts: 20, detail: 8 }, { y: 0.3 }, 0.18)] });

/** Hoodoo: a weathered sandstone tower with a harder cap. ~7 m tall. */
function hoodoo() {
  const rng = createRng(77);
  const layers = [];
  let y = -0.6;
  for (let i = 0; i < 9; i++) {
    const cap = i === 8;
    const h = cap ? 0.8 : 1.25;
    const r = cap ? 1.7 : 2.3 - i * 0.14 + (i % 2 ? -0.12 : 0.1);
    const geo = chiselled(80 + i, { size: [r, h, r * 0.92], cuts: 14, detail: 5, flatBottom: -0.75 });
    layers.push(sandstone(move(geo, { x: (rng() - 0.5) * 0.25, y: y + h * 0.75, z: (rng() - 0.5) * 0.25, ry: rng() * 6 }), 5, 0.4, -0.2));
    y += 0.85;
  }
  layers.push(stone(95, { size: [0.7, 0.5, 0.6], detail: 4 }, { x: 2.6, y: 0.1, z: 0.5 }));
  layers.push(stone(96, { size: [0.45, 0.35, 0.5], detail: 3 }, { x: -2.2, y: 0.05, z: 1.2 }));
  return { Stone: layers };
}

// ---------------------------------------------------------------- roadside
/** Wires attach at x = ±0.85, y = 6.82 (see src/world/scenery.js). */
function utilityPole() {
  const H = 7.2;
  const wood = [paint(bar([0, -0.4, 0], [0, H, 0], 0.17, 14, 0.12), (p) => new THREE.Color(0x8a6547).multiplyScalar(0.6 + 0.4 * Math.min(1, Math.max(0, p.y / 1.5))))];
  // grain runs along V; stretch the UVs so it repeats up the pole
  const uv = wood[0].attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 5);
  const arm = box(0.13, 2.1, 0.13).rotateZ(Math.PI / 2);
  wood.push(paint(arm.translate(0, 6.55, 0.14), 0x7d5a3e));
  const steel = [
    bar([-0.6, 6.5, 0.14], [0, 5.85, 0.12], 0.02),
    bar([0.6, 6.5, 0.14], [0, 5.85, 0.12], 0.02),
    new THREE.CylinderGeometry(0.135, 0.135, 0.06, 14).translate(0, H, 0),
    ...[0.9, 6.35, 5.8].map((y) => new THREE.CylinderGeometry(0.168 - y * 0.0055, 0.17 - y * 0.0055, 0.05, 14).translate(0, y, 0)),
  ];
  const profile = [[0.02, 0], [0.075, 0.01], [0.08, 0.05], [0.045, 0.07], [0.07, 0.09], [0.07, 0.13], [0.035, 0.15], [0.05, 0.18], [0.03, 0.21], [0, 0.215]];
  const glass = [];
  for (const x of [-0.85, 0.85]) {
    steel.push(bar([x, 6.55, 0.14], [x, 6.66, 0.02], 0.02));
    glass.push(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14).translate(x, 6.63, 0));
  }
  return { Wood: wood, Steel: steel, Insulator: glass };
}

/** Reflector post: origin at road level, reflector faces -Z (oncoming traffic). */
function marker() {
  return {
    Enamel: [paint(box(0.11, 1.0, 0.07).translate(0, 0.4, 0), PALETTE.carTrim)],
    Rubber: [box(0.118, 0.2, 0.078).translate(0, 0.72, 0), box(0.2, 0.06, 0.18).translate(0, 0.01, 0)],
    Reflector: [box(0.07, 0.13, 0.02, 0.008).translate(0, 0.72, -0.045)],
  };
}

// ------------------------------------------------------------- finish arch
// Assembled in src/road/roadMesh.js: posts at the road edges, FinishBeam
// stretched along X between them, FinishSign centred on the beam.
const ARCH_H = 6.2;

function truss(length, half, bays) {
  const parts = [];
  const legs = [[-half, -half], [half, -half], [half, half], [-half, half]];
  for (const [x, z] of legs) parts.push(bar([x, 0, z], [x, length, z], 0.045, 10));
  for (let k = 0; k < bays; k++) {
    const y0 = (k / bays) * length;
    const y1 = ((k + 1) / bays) * length;
    legs.forEach(([x, z], i) => {
      const [x2, z2] = legs[(i + 1) % 4];
      const flip = (k + i) % 2;
      parts.push(bar(flip ? [x, y1, z] : [x, y0, z], flip ? [x2, y0, z2] : [x2, y1, z2], 0.02, 6));
      parts.push(bar([x, y1, z], [x2, y1, z2], 0.02, 6));
    });
  }
  return parts;
}

function checkerFlag() {
  const pts = { light: [], dark: [] };
  const [nx, ny, w, h] = [16, 10, 1.5, 0.95];
  const at = (i, j) => {
    const u = i / nx;
    return V(u * w, (j / ny) * h - u * u * 0.18, Math.sin(u * 7 + j * 0.12) * 0.13 * u);
  };
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const list = ((i >> 1) + (j >> 1)) % 2 ? pts.dark : pts.light;
      list.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
    }
  return [triangles(pts.light, 0xf5efe0), triangles(pts.dark, 0x17151a)];
}

function finishPost() {
  return {
    Paint: truss(ARCH_H, 0.2, 9),
    Concrete: [box(0.95, 1.1, 0.95, 0.06).translate(0, -0.25, 0)],
    Steel: [
      box(0.6, 0.05, 0.6).translate(0, 0.32, 0),
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.CylinderGeometry(0.03, 0.03, 0.08, 6).translate(x * 0.25, 0.37, z * 0.25)),
      box(0.56, 0.06, 0.56).translate(0, ARCH_H, 0),
      bar([0, ARCH_H, 0], [0, ARCH_H + 1.9, 0], 0.03),
      new THREE.SphereGeometry(0.06, 12, 8).translate(0, ARCH_H + 1.93, 0),
    ],
    Cloth: checkerFlag().map((g) => g.translate(0.02, ARCH_H + 0.9, 0)),
  };
}

/** One metre of beam along X, centred on the origin; stretched to fit in the game. */
const finishBeam = () => ({
  Paint: [-0.2, 0.2].flatMap((y) => [-0.2, 0.2].map((z) => bar([-0.5, y, z], [0.5, y, z], 0.045, 10))),
});

const LETTERS = {
  F: ['####', '#...', '###.', '#...', '#...'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  S: ['####', '#...', '####', '...#', '####'],
  H: ['#..#', '#..#', '####', '#..#', '#..#'],
};

function finishSign() {
  const [w, h] = [5.6, 1.5];
  const cell = 0.19;
  const word = [...'FINISH'].map((c) => LETTERS[c]);
  const cols = word.reduce((s, l) => s + l[0].length + 1, -1);
  const glyphs = [];
  let col = 0;
  for (const letter of word) {
    letter.forEach((row, r) =>
      [...row].forEach((c, i) => {
        if (c !== '#') return;
        // drivers look toward +Z, so their right is -X
        glyphs.push(box(cell * 1.02, cell * 1.02, 0.1, 0.012).translate(-(col + i - (cols - 1) / 2) * cell, (2 - r) * cell, -0.36));
      }),
    );
    col += letter[0].length + 1;
  }
  const lamps = [];
  const steel = [];
  for (const x of [-2.1, -0.7, 0.7, 2.1]) {
    steel.push(bar([x, h / 2, -0.28], [x, h / 2 + 0.22, -0.7], 0.022));
    steel.push(new THREE.ConeGeometry(0.15, 0.2, 14, 1, true).translate(x, h / 2 + 0.2, -0.72));
    lamps.push(new THREE.SphereGeometry(0.08, 12, 8).translate(x, h / 2 + 0.13, -0.72));
  }
  return {
    Paint: [box(w, h, 0.12, 0.05).translate(0, 0, -0.29)],
    Enamel: [
      ...[-1, 1].flatMap((s) => [
        paint(box(w + 0.12, 0.09, 0.18, 0.03).translate(0, (s * h) / 2, -0.29), PALETTE.carTrim),
        paint(box(0.09, h + 0.12, 0.18, 0.03).translate((s * w) / 2, 0, -0.29), PALETTE.carTrim),
      ]),
    ],
    Letters: glyphs,
    Steel: steel,
    Lamp: lamps,
  };
}

// ------------------------------------------------------------------ export
// Metalness and roughness follow the car: glossy paint, brushed metal, matte rubber.
const steel = { color: 0xb9b4aa, metallic: 0.85, roughness: 0.38 };
const enamel = { metallic: 0.1, roughness: 0.4 };
const files = {
  'car.glb': [
    {
      Paint: { metallic: 0.25, roughness: 0.38, clearcoat: 1 },
      Glass: { color: 0x10181c, metallic: 0, roughness: 0.03, opacity: 0.62 },
      Chrome: { color: 0xe4e2dd, metallic: 1, roughness: 0.12 },
      Steel: steel,
      Alloy: { color: 0xc9c7c2, metallic: 0.9, roughness: 0.28 },
      Mirror: { color: 0xffffff, metallic: 1, roughness: 0.02 },
      Shadow: { color: 0x0d0c0e, roughness: 0.85, doubleSided: true },
      Rubber: { color: 0x19181a, roughness: 0.7 },
      Tyre: { color: 0x222022, roughness: 0.92 },
      Leather: { color: 0x7b4a2d, roughness: 0.55 },
      Enamel: enamel,
      Headlight: { color: 0xffffff, roughness: 0.05, emissive: PALETTE.headlight, emissiveStrength: 1.6, clearcoat: 1 },
      Taillight: { color: 0xa80f0c, roughness: 0.12, emissive: 0xff1a10, emissiveStrength: 1.4, clearcoat: 1 },
      Indicator: { color: 0xd8700f, roughness: 0.12, emissive: 0x5a2400, clearcoat: 1 },
      Reverse: { color: 0xe8e4dc, roughness: 0.12, clearcoat: 1 },
    },
    { CarBody: carBody(), CarWheel: carWheel() },
  ],
  'cacti.glb': [
    {
      Skin: { roughness: 0.55, maps: skinMaps },
      Spines: { roughness: 0.6, doubleSided: true },
      Bloom: { roughness: 0.6, doubleSided: true },
    },
    {
      Saguaro: saguaro(4.6, [
        { y: 1.75, reach: 0.95, rise: 2.0, turn: 0, r: 0.23 },
        { y: 2.45, reach: 0.8, rise: 1.5, turn: 2.8, r: 0.2 },
      ]),
      SaguaroTall: saguaro(5.8, [
        { y: 2.2, reach: 0.95, rise: 2.3, turn: 0.4, r: 0.23 },
        { y: 2.9, reach: 0.85, rise: 1.7, turn: 2.4, r: 0.21 },
        { y: 3.3, reach: 0.75, rise: 1.2, turn: 4.4, r: 0.19 },
      ]),
      SaguaroYoung: saguaro(2.6, []),
      BarrelCactus: barrel(),
      PricklyPear: pricklyPear(),
      Shrub: shrub(),
    },
  ],
  'rocks.glb': [
    { Stone: { roughness: 0.82, maps: rockMaps } },
    { RockCluster: rockCluster(), Boulder: boulder(), Hoodoo: hoodoo() },
  ],
  'roadside.glb': [
    {
      Wood: { roughness: 0.85, maps: woodMaps },
      Steel: steel,
      Insulator: { color: 0x3f8f86, metallic: 0.2, roughness: 0.12 },
      Enamel: enamel,
      Rubber: { color: PALETTE.tyre, roughness: 0.9 },
      Reflector: { color: 0xff9a2e, emissive: 0xff7a18, roughness: 0.25 },
    },
    { UtilityPole: utilityPole(), Marker: marker() },
  ],
  'finish.glb': [
    {
      Paint: { color: 0xc4462f, metallic: 0.15, roughness: 0.42 },
      Concrete: { color: 0xb09c88, roughness: 0.9, maps: rockMaps, normalScale: 0.4 },
      Steel: steel,
      Cloth: { roughness: 0.8, doubleSided: true },
      Enamel: enamel,
      Letters: { color: 0xf8eed8, emissive: 0x6b5a3c, roughness: 0.4 },
      Lamp: { color: PALETTE.headlight, emissive: PALETTE.headlight },
    },
    { FinishPost: finishPost(), FinishBeam: finishBeam(), FinishSign: finishSign() },
  ],
};
for (const [name, [materials, models]] of Object.entries(files)) {
  const stats = await writeGlb(OUT + name, materials, models);
  console.log(`${name} ${(statSync(OUT + name).size / 1024).toFixed(0)} kB: ${stats.join(', ')}`);
}
