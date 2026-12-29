// Modelling helpers for scripts/build-models.mjs: textures, shapes and GLB export.
import { deflateSync, crc32 } from 'node:zlib';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { createRng } from '../../src/world/noise.js';

export { createRng };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ------------------------------------------------------------------ textures

export function encodePng(size, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) rows.set(rgb.subarray(y * size * 3, (y + 1) * size * 3), y * (size * 3 + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Tileable fractal noise in 0..1 with separate frequencies per axis. */
export function tileNoise(seed, fx, fy, octaves = 4) {
  const rng = createRng(seed);
  const layers = Array.from({ length: octaves }, (_, o) => {
    const w = fx << o;
    const h = fy << o;
    return { w, h, amp: 0.5 ** o, v: Float32Array.from({ length: w * h }, rng) };
  });
  const norm = layers.reduce((s, l) => s + l.amp, 0);
  return (u, v) => {
    let sum = 0;
    for (const { w, h, amp, v: g } of layers) {
      const x = u * w;
      const y = v * h;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const sx = (x - x0) ** 2 * (3 - 2 * (x - x0));
      const sy = (y - y0) ** 2 * (3 - 2 * (y - y0));
      const at = (i, j) => g[(j % h) * w + (i % w)];
      const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
      const bot = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
      sum += (top * (1 - sy) + bot * sy) * amp;
    }
    return sum / norm;
  };
}

/** Turn a height function (u, v) → 0..1 into a detail colour map and a normal map. */
export function surfaceMaps(height, { size = 256, dark = 0.6, bump = 3 } = {}) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const color = new Uint8Array(size * size * 3);
  const normal = new Uint8Array(size * size * 3);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 3;
      color.fill(Math.round(255 * clamp01(dark + (1 - dark) * at(x, y) * 1.3)), o, o + 3);
      const nx = (at(x - 1, y) - at(x + 1, y)) * bump;
      const ny = (at(x, y + 1) - at(x, y - 1)) * bump; // rows run down, V+ in the normal map runs up
      const len = Math.hypot(nx, ny, 1);
      normal.set([nx / len, ny / len, 1 / len].map((c) => Math.round((c * 0.5 + 0.5) * 255)), o);
    }
  return { color: encodePng(size, color), normal: encodePng(size, normal) };
}

// -------------------------------------------------------------------- shapes

/** Give a geometry vertex colours. `color` is a hex value or (position, normal) => THREE.Color. */
export function paint(geo, color) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const out = new Float32Array(p.count * 3);
  const flat = typeof color === 'function' ? null : new THREE.Color(color);
  const vp = new THREE.Vector3();
  const vn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const c = flat ?? color(vp.fromBufferAttribute(p, i), vn.fromBufferAttribute(n, i));
    out.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

export function move(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  return geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)));
}

/** Round bar between two points. */
export function bar(a, b, r, seg = 8, r2 = r) {
  const va = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(va);
  const geo = new THREE.CylinderGeometry(r2, r, dir.length(), seg);
  geo.translate(0, dir.length() / 2, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  return geo.translate(va.x, va.y, va.z);
}

/**
 * Ribbed, round-tipped stem swept along a curve: cactus trunks and arms.
 * Returns the skin (grooves darker than ridges) and spines along every ridge.
 */
export function ribbedStem(points, { radius, ribs, depth = 0.22, rings = 16, color, groove, spineStep = 0.3, spine = 0.09, base = 1 }) {
  const curve = points.length === 2 ? new THREE.LineCurve3(...points) : new THREE.CatmullRomCurve3(points);
  const length = curve.getLength();
  const seg = ribs * 4;
  const frames = curve.computeFrenetFrames(rings, false);
  const cap = Math.min(0.45, radius / length);
  // rings are denser toward the tip so the dome is round
  const ringT = Array.from({ length: rings + 1 }, (_, i) => {
    const t = i / rings;
    return t < 0.6 ? (t / 0.6) * (1 - cap) : 1 - cap * (1 - Math.sin((((t - 0.6) / 0.4) * Math.PI) / 2));
  });
  const radiusAt = (t) => {
    const k = Math.max(0, (t - (1 - cap)) / cap);
    return radius * Math.sqrt(Math.max(0, 1 - k * k)) * (base + (1 - base) * Math.min(1, t * 3));
  };
  const cRidge = new THREE.Color(color);
  const cGroove = new THREE.Color(groove);
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const frameAt = (t) => {
    const i = Math.min(rings, Math.round(t * rings));
    return [frames.normals[i], frames.binormals[i], frames.tangents[i]];
  };
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  ringT.forEach((t, i) => {
    const centre = curve.getPointAt(Math.min(1, t));
    const [N, B] = frameAt(t);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const ridge = 0.5 + 0.5 * Math.cos(a * ribs);
      const r = radiusAt(t) * (1 - depth * (1 - ridge));
      v.copy(centre).addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r);
      pos.push(v.x, v.y, v.z);
      uv.push((j / seg) * 2, (t * length) / 1.2);
      c.copy(cGroove).lerp(cRidge, ridge ** 0.8).multiplyScalar(0.8 + 0.3 * t);
      col.push(c.r, c.g, c.b);
      if (i > 0 && j > 0) {
        const k = seg + 1;
        const [p, q, r2, s] = [(i - 1) * k + j - 1, (i - 1) * k + j, i * k + j - 1, i * k + j];
        idx.push(p, q, r2, q, s, r2);
      }
    }
  });
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  skin.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  skin.setIndex(idx);
  skin.computeVertexNormals();

  const spikes = [];
  const n = Math.max(1, Math.floor(length / spineStep));
  for (let k = 0; k < n; k++)
    for (let r = 0; r < ribs; r++) {
      const t = Math.min(0.985, (k + 0.6 + (r % 2) * 0.4) / n);
      const [N, B, T] = frameAt(t);
      const a = (r / ribs) * Math.PI * 2;
      const out = new THREE.Vector3().addScaledVector(N, Math.cos(a)).addScaledVector(B, Math.sin(a));
      const root = curve.getPointAt(t).addScaledVector(out, radiusAt(t) * 0.98);
      const side = new THREE.Vector3().crossVectors(out, T).normalize();
      spikes.push(...spineTuft(root, out, side, T, spine));
    }
  return { skin, spines: spikes };
}

/** Three thin blades fanning out from one areole. Returns raw positions. */
export function spineTuft(root, out, side, up, len) {
  const res = [];
  for (const [a, b] of [[-0.7, 0.35], [0.7, 0.35], [0, -0.55]]) {
    const tip = root.clone().addScaledVector(out, len).addScaledVector(side, a * len).addScaledVector(up, b * len);
    const w = len * 0.07;
    res.push(root.clone().addScaledVector(side, -w), root.clone().addScaledVector(side, w), tip);
  }
  return res;
}

export function triangles(points, color) {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(points.length * 2), 2));
  geo.computeVertexNormals();
  return paint(geo, color);
}

/** Box-project UVs (metres / scale) from the face normals of a non-indexed geometry. */
export function boxUv(geo, scale) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, i + k));
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    [a, b, c].forEach((v, k) => {
      const [s, t] = y >= x && y >= z ? [v.x, v.z] : x >= z ? [v.z, v.y] : [v.x, v.y];
      uv.set([s / scale, t / scale], (i + k) * 2);
    });
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Chiselled rock: a sphere cut by random planes, roughened, with crisp creases. */
export function chiselled(seed, { size = [1, 0.7, 1], cuts = 16, detail = 7, rough = 0.03, flatBottom = -0.35 }) {
  const rng = createRng(seed);
  const planes = Array.from({ length: cuts }, () => ({
    n: new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 0.8, rng() * 2 - 1).normalize(),
    d: 0.62 + rng() * 0.25,
  }));
  let geo = new THREE.IcosahedronGeometry(1, detail);
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of planes) {
      const over = v.dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over);
    }
    v.multiplyScalar(1 + (rng() - 0.5) * rough);
    v.set(v.x * size[0], Math.max(flatBottom, v.y) * size[1], v.z * size[2]);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return boxUv(toCreasedNormals(geo, 0.45), 1.6);
}

// -------------------------------------------------------------------- export

/**
 * Write one GLB.
 * materials: { name: { color?, metallic, roughness, maps?, normalScale?, emissive?, emissiveStrength?, clearcoat?, opacity?, doubleSided? } }
 * models:    { nodeName: { materialName: [geometry, ...] } } — one mesh per model, one primitive per material
 */
export async function writeGlb(path, materials, models) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('Scene');
  doc.getRoot().setDefaultScene(scene);
  const textures = new Map();
  const texture = (png, name) => {
    if (!textures.has(png)) textures.set(png, doc.createTexture(name).setImage(png).setMimeType('image/png'));
    return textures.get(png);
  };
  const mats = {};
  for (const [name, m] of Object.entries(materials)) {
    const c = new THREE.Color(m.color ?? 0xffffff);
    const mat = (mats[name] = doc
      .createMaterial(name)
      .setBaseColorFactor([c.r, c.g, c.b, 1])
      .setMetallicFactor(m.metallic ?? 0)
      .setRoughnessFactor(m.roughness ?? 0.8)
      .setDoubleSided(!!m.doubleSided));
    if (m.maps) {
      mat.setBaseColorTexture(texture(m.maps.color, `${name}-color`));
      mat.setNormalTexture(texture(m.maps.normal, `${name}-normal`)).setNormalScale(m.normalScale ?? 1);
    }
    if (m.emissive) {
      const e = new THREE.Color(m.emissive);
      mat.setEmissiveFactor([e.r, e.g, e.b]);
      if (m.emissiveStrength) {
        const strength = doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength();
        mat.setExtension('KHR_materials_emissive_strength', strength.setEmissiveStrength(m.emissiveStrength));
      }
    }
    if (m.clearcoat) {
      const coat = doc.createExtension(KHRMaterialsClearcoat).createClearcoat();
      mat.setExtension('KHR_materials_clearcoat', coat.setClearcoatFactor(m.clearcoat).setClearcoatRoughnessFactor(0.04));
    }
    if (m.opacity) mat.setAlphaMode('BLEND').setBaseColorFactor([c.r, c.g, c.b, m.opacity]);
  }
  const stats = [];
  for (const [name, parts] of Object.entries(models)) {
    const mesh = doc.createMesh(name);
    let tris = 0;
    for (const [matName, geos] of Object.entries(parts)) {
      const ready = geos.map((g) => {
        const out = g.index ? g : mergeVertices(g, 1e-5);
        if (!out.attributes.color) paint(out, 0xffffff);
        return out;
      });
      const geo = mergeGeometries(ready);
      const acc = (attr, type) => doc.createAccessor().setType(type).setArray(new Float32Array(attr.array)).setBuffer(buffer);
      const count = geo.attributes.position.count;
      const Index = count > 65535 ? Uint32Array : Uint16Array;
      mesh.addPrimitive(
        doc
          .createPrimitive()
          .setAttribute('POSITION', acc(geo.attributes.position, 'VEC3'))
          .setAttribute('NORMAL', acc(geo.attributes.normal, 'VEC3'))
          .setAttribute('TEXCOORD_0', acc(geo.attributes.uv, 'VEC2'))
          .setAttribute('COLOR_0', acc(geo.attributes.color, 'VEC3'))
          .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Index(geo.index.array)).setBuffer(buffer))
          .setMaterial(mats[matName]),
      );
      tris += geo.index.count / 3;
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
    stats.push(`${name} ${tris} tris`);
  }
  await new NodeIO().registerExtensions([KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength]).write(path, doc);
  return stats;
}
