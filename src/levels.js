import { CONFIG } from './config.js';

/**
 * Levels are plain data: a list of road segments laid end to end.
 *
 * Segment types
 *   straight  { length }
 *   slope     { length, grade }            grade = rise per metre (negative = downhill)
 *   curve     { length, angle, grade? }    angle in degrees, positive = right turn
 *   hills     { legs: [{ length, rise, angle? }] }
 *                                          mountain range: each leg eases up (+rise) or down (-rise)
 *
 * Optional on any segment
 *   wave   { count, depth } dips added on top of the grade: down first, then back up
 *   width  road width (blends in over the first metres of the segment)
 *   sink   how far the ground sits below the road (> CONFIG.fail.elevatedSink = canyon, no sand)
 *
 * The finish line is placed at the end of the last segment. A run-out
 * straight is added after it automatically.
 */
export function getLevels() {
  const L1 = CONFIG.level1;
  const L2 = CONFIG.level2;
  const sharp = L2.curveSharpness;
  const g = -L2.downhillGrade;
  const dip = { count: 1, depth: L2.curveWave };
  const leg = (length, rise, angle = 0) => ({ length, rise: rise * L2.hillScale, angle });

  return [
    {
      id: 1,
      title: 'Level 1',
      subtitle: 'Just drive.',
      speed: L1.speed,
      drift: L1.drift,
      segments: [{ type: 'straight', length: L1.length, width: L1.roadWidth }],
    },
    {
      id: 2,
      title: 'Level 2',
      subtitle: 'Same road. Basically.',
      speed: L2.speed,
      drift: L2.drift,
      mountains: L2.mountains,
      segments: [
        { type: 'straight', length: 140, width: L2.roadWidth },

        // 1. S-curves on a downhill slope: left, right, left, right
        { type: 'curve', length: 80, angle: -65 * sharp, grade: g, width: L2.curveWidth, wave: dip },
        { type: 'curve', length: 115, angle: 110 * sharp, grade: g, wave: dip },
        { type: 'curve', length: 115, angle: -110 * sharp, grade: g, wave: dip },
        { type: 'curve', length: 80, angle: 65 * sharp, grade: g, wave: dip },

        // 2. The mountain range: a narrow ridge road that dives and climbs, over and over.
        //    The sharper crests throw the car into the air.
        { type: 'slope', length: 50, grade: 0, width: L2.rangeWidth, sink: 12 },
        {
          type: 'hills',
          sink: 14,
          legs: [
            leg(46, -10),
            leg(50, 14),
            leg(52, -18),
            leg(46, 12, 10),
            leg(44, -13),
            leg(60, 22, -14),
            leg(62, -27),
            leg(50, 17, 10),
            leg(44, -13),
            leg(46, 12),
          ],
        },
        { type: 'straight', length: 40, sink: 12 },

        // 3. More S-curves, tighter and narrower
        { type: 'curve', length: 75, angle: 80 * sharp, width: L2.finalCurveWidth, sink: 0 },
        { type: 'curve', length: 90, angle: -120 * sharp, wave: dip },
        { type: 'curve', length: 90, angle: 120 * sharp, wave: dip },
        { type: 'curve', length: 75, angle: -80 * sharp },

        // 4. Finish
        { type: 'straight', length: 70, width: L2.roadWidth },
      ],
    },
  ];
}
