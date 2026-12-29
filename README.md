# The Lonely Road

A small browser driving game built with **Three.js** and **Vite**. It looks like a relaxing,
almost boring drive through a desert at dusk. It isn't. Inspired by *Desert Bus*.

- **Level 1:** a short, wide, straight road with the finish arch in sight from the start. You can win it hands-off.
- **Level 2:** same road, no warning. Rolling S-curves, then a mountain range: a narrow ridge road over a
  canyon that dives and climbs again and again and throws the car off the crests, then tighter S-curves to
  the finish.

The car accelerates on its own. There is no brake and no reverse: you only steer. Leave the road, fall
off it, or flip the car and you restart the current level from the start, with a taunt that gets meaner
the more attempts you need.

The car and scenery are GLB models with PBR materials, built by `scripts/build-models.mjs` along with the
ground texture. The sky, asphalt texture and sound are generated in code at runtime.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve the production build
npm run simulate   # headless check: an autopilot must finish both levels
npm run models     # rebuild src/assets/models/*.glb after editing a model
```

Requires Node 18+.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | `A` / `D` or `←` / `→` | on-screen ◀ ▶ buttons |
| Try again / start | `Enter` / `Space` | button |
| Mute | `M` | speaker button |

## Deploy

It's a static site, with `base: './'` so it works from any path.

- **Netlify:** `netlify.toml` is included (build `npm run build`, publish `dist`).
- **Vercel:** import the repo; Vite is auto-detected (output `dist`).

## Project structure

```
src/
  config.js            every tunable number (speed, road widths, curve sharpness, drop height, physics, camera)
  levels.js            levels as data: lists of straight / slope / curve / hills segments
  palette.js           shared color palette
  road/roadPath.js     segments → centre-line samples + road queries (pure JS)
  road/roadMesh.js     road surface, side walls, finish arch
  road/levelBuilder.js builds a level: road + terrain + scenery
  physics/vehicle.js   arcade car controller with gravity, jumps and fail detection (pure JS)
  physics/fixedStep.js fixed-timestep accumulator
  physics/autopilot.js test driver (used by `npm run simulate` and `?autopilot`)
  car/carModel.js      assembles the car from car.glb
  car/layout.js        wheel positions, shared with the model builder
  car/car.js           links physics to visuals, with interpolation
  camera/chaseCamera.js chase cam with trauma-based shake
  world/               terrain height field, ground material, GLB loading, scenery (instanced), sky, noise
  assets/              car and scenery GLBs, ground texture (generated, committed)
  fx/dust.js           pooled dust particles
  audio/audio.js       WebAudio synth: engine, wind, crash, landings, jingles
  taunts.js            crash and finish messages by tier
  ui/                  DOM HUD and screens, keyboard and touch input
  storage.js           best time and fewest attempts in localStorage
```

### Tuning

Change values in `src/config.js` (e.g. `level2.curveSharpness`, `level2.hillScale`,
`level2.rangeWidth`, `level2.speed`), then run `npm run simulate` to confirm both levels can still
be finished. To change the course itself, edit the segment lists in `src/levels.js`.

### Models

Shapes, colours and materials live in `scripts/build-models.mjs` (the car in `scripts/models/car.mjs`); run `npm run models` to regenerate. To
use your own model instead, export a GLB whose node has the same name (`Saguaro`, `Boulder`,
`UtilityPole`...), 1 unit = 1 metre, with its origin on the ground.

### Using another car

`src/car/carModel.js` documents what a car model must return. A replacement `car.glb` needs a `CarBody`
node (origin on the ground between the wheels, facing +Z) and a `CarWheel` node (centred on the hub, outer
face toward +X). Set the wheel positions in `src/car/layout.js`.

### Physics

The car uses a custom arcade controller, not a physics engine. The road works as a height function, so
the car can't snag on collision meshes or jitter, and jumps come from plain ballistic motion when the
ground drops away faster than gravity. It steps at a fixed 120 Hz and rendering interpolates between
steps.

### Dev URL parameters

`?autopilot` drives by itself · `?level=2` starts on Level 2 · `?at=600` starts 600 m along the road.
