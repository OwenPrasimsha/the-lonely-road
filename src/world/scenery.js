import * as THREE from 'three';
import { createRng } from './noise.js';
import { PALETTE } from '../palette.js';
import { instancedModel } from './models.js';

const WIRE_Y = 6.82; // insulator height on the UtilityPole model
const WIRE_X = 0.85;

/** What grows where: [model, share, min scale, max scale, sink into the ground]. */
const DESERT = [
  ['Saguaro', 0.16, 0.8, 1.3, 0.05],
  ['SaguaroTall', 0.1, 0.8, 1.2, 0.05],
  ['SaguaroYoung', 0.08, 0.6, 1.1, 0.05],
  ['BarrelCactus', 0.13, 0.6, 1.2, 0.03],
  ['PricklyPear', 0.12, 0.7, 1.3, 0.03],
  ['Shrub', 0.17, 0.8, 1.6, 0.02],
  ['RockCluster', 0.16, 0.5, 1.8, 0.1],
  ['Boulder', 0.08, 1.2, 3.4, 0.3],
];
const TOWER = ['Hoodoo', 0, 0.9, 1.9, 0.6];
const TOWER_CLEARANCE = 24; // hoodoos stay this far from the road edge (m)

/** Scatter cacti and rocks, line the road with reflector posts and run utility poles beside it. */
export function createScenery(road, field, cfg, models, { towers = 0 } = {}) {
  const rng = createRng(cfg.seed + road.samples.length);
  const S = road.samples;
  const group = new THREE.Group();
  const placed = {};
  const one = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  const place = ([name, , min, max, sink], x, z) => {
    const { h } = field.heightAt(x, z);
    const scale = min + rng() * (max - min);
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    (placed[name] ??= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, h - sink * scale, z), q, new THREE.Vector3(scale, scale, scale)));
  };

  for (let s = 0; s < road.length; s += cfg.propSpacing * (0.5 + rng())) {
    const p = S[road.indexAtS(s)];
    const side = rng() < 0.5 ? -1 : 1;
    const offset = p.width / 2 + 6 + rng() ** 2 * 110;
    if (p.sink > 2 && offset < p.width / 2 + 36) continue; // keep the canyon clear
    const rx = -Math.cos(p.heading);
    const rz = Math.sin(p.heading);
    const x = p.x + rx * offset * side + (rng() - 0.5) * 6;
    const z = p.z + rz * offset * side + (rng() - 0.5) * 6;
    // too close to another bit of a winding road?
    const clear = field.nearest(x, z).dist - p.width / 2;
    if (clear < 4) continue;
    if (clear > TOWER_CLEARANCE && rng() < towers) {
      place(TOWER, x, z);
      continue;
    }
    let r = rng();
    place(DESERT.find(([, share]) => (r -= share) < 0) ?? DESERT[0], x, z);
  }

  for (const [name, list] of Object.entries(placed)) group.add(instancedModel(models[name], list));

  // --- reflector posts on both edges: they show where the road goes behind a crest
  const markers = [];
  for (let s = 0; s < road.length; s += cfg.markerSpacing) {
    const p = S[road.indexAtS(s)];
    q.setFromAxisAngle(up, p.heading);
    for (const side of [-1, 1]) {
      const off = (p.width / 2 - 0.12) * side;
      const at = new THREE.Vector3(p.x - Math.cos(p.heading) * off, p.y, p.z + Math.sin(p.heading) * off);
      markers.push(new THREE.Matrix4().compose(at, q, one));
    }
  }
  group.add(instancedModel(models.Marker, markers));

  // --- utility poles and sagging wires on the right-hand side
  const poles = [];
  const tops = [];
  for (let s = 10; s < road.length; s += cfg.poleSpacing) {
    const p = S[road.indexAtS(s)];
    if (p.sink > 2) {
      tops.push(null); // break the wire across the canyon
      continue;
    }
    const off = p.width / 2 + 4;
    const x = p.x - Math.cos(p.heading) * off;
    const z = p.z + Math.sin(p.heading) * off;
    if (field.nearest(x, z).dist < p.width / 2 + 2) {
      tops.push(null);
      continue;
    }
    const { h } = field.heightAt(x, z);
    q.setFromAxisAngle(up, p.heading);
    poles.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h - 0.1, z), q, one));
    tops.push({ x, y: h - 0.1 + WIRE_Y, z, heading: p.heading });
  }
  group.add(instancedModel(models.UtilityPole, poles));

  const wire = [];
  for (let i = 1; i < tops.length; i++) {
    const a = tops[i - 1];
    const b = tops[i];
    if (!a || !b) continue;
    for (const k of [-WIRE_X, WIRE_X]) {
      const ax = a.x - Math.cos(a.heading) * k;
      const az = a.z + Math.sin(a.heading) * k;
      const bx = b.x - Math.cos(b.heading) * k;
      const bz = b.z + Math.sin(b.heading) * k;
      const N = 10;
      for (let j = 0; j < N; j++) {
        for (const t of [j / N, (j + 1) / N]) {
          const sag = Math.sin(t * Math.PI) * 1.1;
          wire.push(ax + (bx - ax) * t, a.y + (b.y - a.y) * t - sag, az + (bz - az) * t);
        }
      }
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  group.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: PALETTE.wire, transparent: true, opacity: 0.7 })));

  return group;
}
