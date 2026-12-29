import * as THREE from 'three';
import { CAR_LAYOUT } from './layout.js';

/**
 * Assemble the car from car.glb (`CarBody` + one `CarWheel` used four times).
 *
 * Car visual contract — anything returned here can drive the game:
 *   root        Object3D, origin at ground level between the wheels, facing +Z
 *   wheels      { fl, fr, rl, rr } Object3Ds that spin around their local X
 *   steerPivots [left, right] Object3Ds rotated around Y for front-wheel steer
 *   rearWheelOffsets  Vector3[] local positions where dust is emitted
 */
export function createCarModel(models) {
  const { wheelRadius, wheelX, frontAxle, rearAxle } = CAR_LAYOUT;
  const root = new THREE.Group();
  root.add(models.CarBody);

  const makeWheel = (side, z) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * wheelX, wheelRadius, z);
    const spin = new THREE.Group();
    const wheel = models.CarWheel.clone();
    if (side < 0) wheel.rotation.y = Math.PI; // the alloy faces outward on both sides
    spin.add(wheel);
    pivot.add(spin);
    root.add(pivot);
    return { pivot, spin };
  };
  const fl = makeWheel(1, frontAxle);
  const fr = makeWheel(-1, frontAxle);
  const rl = makeWheel(1, rearAxle);
  const rr = makeWheel(-1, rearAxle);

  return {
    root,
    wheels: { fl: fl.spin, fr: fr.spin, rl: rl.spin, rr: rr.spin },
    steerPivots: [fl.pivot, fr.pivot],
    rearWheelOffsets: [1, -1].map((side) => new THREE.Vector3(side * wheelX, 0.05, rearAxle - 0.2)),
  };
}
