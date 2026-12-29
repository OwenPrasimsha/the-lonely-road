import * as THREE from 'three';
import { PALETTE } from '../palette.js';
import groundUrl from '../assets/textures/ground.png';

/**
 * Sand and rock in one material, used by the terrain and the ridge walls.
 * Vertex `color` tints the sand; vertex `rock` (0..1) blends to layered
 * sandstone, textured from three sides so cliffs don't stretch.
 * ground.png packs height maps: R = wind-rippled sand, G = rock, B = broad mottling.
 */
export async function createGroundMaterial() {
  const tex = await new THREE.TextureLoader().loadAsync(groundUrl);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      groundTex: { value: tex },
      rockA: { value: new THREE.Color(PALETTE.rock) },
      rockB: { value: new THREE.Color(PALETTE.rockDark) },
      rockC: { value: new THREE.Color(PALETTE.rockLight) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rock;\nvarying float vRock;\nvarying vec3 vWorld;\nvarying vec3 vWorldN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = rock;\nvWorld = position;\nvWorldN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D groundTex;
        uniform vec3 rockA, rockB, rockC;
        varying float vRock;
        varying vec3 vWorld;
        varying vec3 vWorldN;
        float rockHeight(vec3 p, vec3 w) {
          p /= 9.0;
          return texture2D(groundTex, p.zy).g * w.x + texture2D(groundTex, p.xz).g * w.y + texture2D(groundTex, p.xy).g * w.z;
        }
        vec2 groundHeight(vec3 p, vec3 w) { return vec2(texture2D(groundTex, p.xz / 6.0).r, rockHeight(p, w)); }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 triW = pow(abs(normalize(vWorldN)), vec3(4.0));
        triW /= triW.x + triW.y + triW.z;
        vec2 gh = groundHeight(vWorld, triW);
        float mottle = texture2D(groundTex, vWorld.xz / 70.0).b;
        float rockMix = smoothstep(0.35, 0.65, vRock + (gh.y - 0.5) * 0.5 + (mottle - 0.5) * 0.3);
        // sandstone layers, bent by the broad noise
        float layer = vWorld.y * 0.42 + mottle * 3.0 + gh.y * 0.5;
        vec3 stone = mix(rockA, rockB, smoothstep(0.35, 0.6, abs(fract(layer) - 0.5) * 2.0) * 0.45);
        stone = mix(stone, rockC, smoothstep(0.72, 0.9, fract(layer * 0.37)) * 0.45);
        stone *= 0.55 + 0.8 * gh.y;
        vec3 sandCol = diffuseColor.rgb * (0.8 + 0.4 * mottle) * (0.88 + 0.24 * gh.x);
        diffuseColor.rgb = mix(sandCol, stone, rockMix);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `{
          // bump from the same heights; ripples fade out before they can shimmer
          float dist = length(vViewPosition);
          vec2 amp = vec2(0.05 * (1.0 - smoothstep(15.0, 70.0, dist)), 0.9 * (1.0 - smoothstep(120.0, 320.0, dist)));
          vec3 px = dFdx(vWorld), py = dFdy(vWorld);
          vec2 hx = (groundHeight(vWorld + px, triW) - gh) * amp;
          vec2 hy = (groundHeight(vWorld + py, triW) - gh) * amp;
          vec2 dH = vec2(mix(hx.x, hx.y, rockMix), mix(hy.x, hy.y, rockMix));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
        }`,
      );
  };
  return material;
}
