import * as THREE from 'three';
import { PALETTE } from '../palette.js';

const TEX_REPEAT = 12; // metres of road per texture tile

/** Asphalt with aggregate, worn wheel tracks, cracks and painted lines. Returns colour + bump maps. */
function createRoadTextures() {
  const W = 512;
  const H = 1024;
  const layer = (fill) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    return g;
  };
  const color = layer('#' + new THREE.Color(PALETTE.asphalt).getHexString());
  const bump = layer('#808080');
  const rnd = Math.random;
  // tyre-polished tracks, two per lane
  for (const u of [0.15, 0.36, 0.64, 0.85]) {
    const x = u * W;
    const grad = color.createLinearGradient(x - 34, 0, x + 34, 0);
    grad.addColorStop(0, 'rgba(18,14,18,0)');
    grad.addColorStop(0.5, 'rgba(18,14,18,0.4)');
    grad.addColorStop(1, 'rgba(18,14,18,0)');
    color.fillStyle = grad;
    color.fillRect(x - 34, 0, 68, H);
  }
  // painted lines sit under the grain so they look worn
  color.fillStyle = '#' + new THREE.Color(PALETTE.roadLine).getHexString();
  for (const [x, h] of [[28, H], [W - 44, H], [W / 2 - 8, H / 2]]) color.fillRect(x, 0, 16, h);
  // aggregate
  for (let i = 0; i < 26000; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 1 + rnd() * 1.6;
    const v = rnd();
    color.fillStyle = v > 0.55 ? `rgba(150,132,128,${0.1 + rnd() * 0.22})` : `rgba(16,12,16,${0.15 + rnd() * 0.3})`;
    color.fillRect(x, y, r, r);
    const b = Math.round(90 + v * 110);
    bump.fillStyle = `rgb(${b},${b},${b})`;
    bump.fillRect(x, y, r, r);
  }
  // cracks
  for (let i = 0; i < 7; i++) {
    let x = rnd() * W;
    let y = 60 + rnd() * (H - 260);
    for (const g of [color, bump]) {
      g.beginPath();
      g.moveTo(x, y);
    }
    for (let k = 0; k < 12; k++) {
      x += (rnd() - 0.5) * 34;
      y += rnd() * 16;
      color.lineTo(x, y);
      bump.lineTo(x, y);
    }
    color.strokeStyle = 'rgba(12,9,12,0.75)';
    bump.strokeStyle = '#202020';
    color.lineWidth = bump.lineWidth = 1.6;
    color.stroke();
    bump.stroke();
  }
  // sand blown over the edges
  for (let i = 0; i < 5000; i++) {
    const d = rnd() ** 3 * 60;
    color.fillStyle = `rgba(214,138,84,${0.1 + rnd() * 0.3})`;
    color.fillRect(rnd() < 0.5 ? d : W - d, rnd() * H, 2, 2);
  }
  const [map, bumpMap] = [color, bump].map((g) => {
    const tex = new THREE.CanvasTexture(g.canvas);
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

function edgePoints(p) {
  const rx = -Math.cos(p.heading);
  const rz = Math.sin(p.heading);
  const hw = p.width / 2;
  return { lx: p.x - rx * hw, lz: p.z - rz * hw, rx: p.x + rx * hw, rz: p.z + rz * hw };
}

/** Road surface (textured ribbon) + side walls dropping to the ground/canyon. */
export function createRoadMesh(road, models, ground) {
  const S = road.samples;
  const group = new THREE.Group();

  // --- surface
  const pos = [];
  const uv = [];
  const idx = [];
  S.forEach((p, i) => {
    const e = edgePoints(p);
    pos.push(e.lx, p.y, e.lz, e.rx, p.y, e.rz);
    const v = p.s / TEX_REPEAT;
    uv.push(0, v, 1, v);
    if (i > 0) {
      const a = (i - 1) * 2;
      const b = i * 2;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  });
  const surf = new THREE.BufferGeometry();
  surf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  surf.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  surf.setIndex(idx);
  surf.computeVertexNormals();
  const surface = new THREE.Mesh(
    surf,
    new THREE.MeshStandardMaterial({ ...createRoadTextures(), bumpScale: 0.7, roughness: 0.85, metalness: 0 }),
  );
  surface.receiveShadow = true;
  group.add(surface);

  // --- side walls: bare rock under the road edge
  const wp = [];
  const pushQuad = (ax, ay, az, bx, by, bz, depthA, depthB) =>
    wp.push(ax, ay, az, bx, by, bz, ax, ay - depthA, az, bx, by, bz, bx, by - depthB, bz, ax, ay - depthA, az);
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1];
    const b = S[i];
    const ea = edgePoints(a);
    const eb = edgePoints(b);
    const da = 0.6 + a.sink;
    const db = 0.6 + b.sink;
    pushQuad(ea.lx, a.y, ea.lz, eb.lx, b.y, eb.lz, da, db); // left wall
    pushQuad(eb.rx, b.y, eb.rz, ea.rx, a.y, ea.rz, db, da); // right wall
  }
  const walls = new THREE.BufferGeometry();
  const count = wp.length / 3;
  walls.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  walls.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wp.length).fill(1), 3));
  walls.setAttribute('rock', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  walls.computeVertexNormals();
  const wallMesh = new THREE.Mesh(walls, ground);
  wallMesh.receiveShadow = true;
  wallMesh.castShadow = true;
  group.add(wallMesh);

  group.add(createFinishLine(road, models));
  return group;
}

function createFinishLine(road, models) {
  const p = road.samples[road.finishIndex];
  const g = new THREE.Group();
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = p.heading;

  // checkered strip
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const ctx = c.getContext('2d');
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#f5efe0';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(p.width, 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.02;
  strip.receiveShadow = true;
  g.add(strip);

  // arch from finish.glb: a post on each side, the beam stretched between them, the sign in the middle
  const half = p.width / 2 + 0.8;
  for (const side of [-1, 1]) {
    const post = models.FinishPost.clone();
    post.position.x = side * half;
    g.add(post);
  }
  const beam = models.FinishBeam.clone();
  beam.position.y = 5.9;
  beam.scale.x = half * 2;
  const sign = models.FinishSign.clone();
  sign.position.y = 5.9;
  g.add(beam, sign);
  return g;
}
