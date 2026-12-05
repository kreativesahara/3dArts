# Blender Car Part Splitter (`split_car.py`)

Splits the merged Sketchfab Porsche GT4 GLB into separate, named, swappable parts with mounting pivots and role-named materials so the runtime code never needs mesh slicing or model-specific measurements.

## Usage

Run headless Blender from the project root:

```bash
blender -b --factory-startup --python tools/blender/split_car.py -- \
  art/porche_gt4_source.glb public/models/porsche_gt4.glb \
  --parts-dir public/models/parts \
  --manifest src/three/playground/carSlots.json \
  --blend art/porsche_gt4_parts.blend
```

- Output axes match glTF / Three.js: `+Y` up, `-Z` front, `-X` left, centered on X/Z with tyres resting on `y = 0`.
- Meshopt geometry compression (`EXT_meshopt_compression`) is enabled by default (pass `--no-compress` to disable), cutting `porsche_gt4.glb` from ~98 MB to ~25 MB and keeping per-version part files small (~18 KB – 3.4 MB).
- Every exported node uses identity rotation `(0, 0, 0)` and identity scale `(1, 1, 1)` with its origin baked to its mounting pivot.
- `--parts-dir` exports each swappable slot version to `public/models/parts/<slot>/<version>.glb` centered at `(0, 0, 0)`, and `--manifest` writes `src/three/playground/carSlots.json` recording each slot's `mount`, `size`, `parent`, and `versions` for lazy loading via `modelCache.js` / `carSlots.js`.

## Named Parts (`30` meshes)

| Part Name | Pivot / Origin Location | Notes |
| --- | --- | --- |
| `shell` | `(0, 0, 0)` | Main painted monocoque & roof |
| `chassis` | `(0, 0, 0)` | Underbody, vents, structural trim |
| `glass` | `(0, 0, 0)` | Windscreen and fixed quarter windows |
| `interior` | `(0, 0, 0)` | Cabin seats, dash, console, steering |
| `front_bumper` | Bottom center mounting edge | Full front fascia assembly |
| `rear_bumper` | Top center mounting edge | Full rear fascia assembly |
| `diffuser` | Upper front edge | Rear carbon aero diffuser |
| `bonnet` | Rear edge center (windscreen end) | Carbon hood hinged at cowl |
| `rear_hatch` | Upper edge center (roof end) | Rear glass + decklid assembly |
| `wing` | Lower pylon center | Rear GT wing |
| `door_L`, `door_R` | Front door hinge axis | Includes painted skin, trim & side window |
| `mirror_L`, `mirror_R` | Inner stalk base | Parented under `door_L` / `door_R` |
| `side_intake_L`, `side_intake_R` | Inner body seam center | Carbon side scoop inserts |
| `headlamp_L`, `headlamp_R` | Rear housing mount | Includes housing, lens, `lamp_head`, `lamp_drl`, `lamp_indicator` |
| `taillamp_L`, `taillamp_R` | Front housing mount | Split LED segments: `lamp_tail`, `lamp_reverse`, `lamp_indicator` |
| `plate_front`, `plate_rear` | Mounting backing face center | Front & rear number plates |
| `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` | Hub center | Tyre, rim, brake disc (spins around local `X`) |
| `caliper_FL`, `caliper_FR`, `caliper_RL`, `caliper_RR` | Hub center | Mounted to `WheelSteer_*` (steers without spinning) |

## Self-Wired Light Units & Anchors

- Each `headlamp_L` / `headlamp_R` object carries its own child empty `anchor_beam` plus a `lamp_wiring` custom property (`extras.lamp_wiring`) declaring which material/mesh drives `indicator`, `drl`, and `headlamp` (plus optional `color` and `beamColor`), and its local emitter coordinates.
- Each `taillamp_L` / `taillamp_R` object carries its own child empties (`anchor_glow_indicator`, `anchor_glow_tail`, `anchor_glow_reverse`) plus `lamp_wiring` mapping `rearIndicator`, `tail`, `brake`, and `reverse`.
- `anchor_rear_light` stays at car root for the rear bumper/floor brake and reverse light wash.
- When any light part is swapped at runtime (`selectSlotVersion` / `mountUploadedPart`), `carParts.js` reads the new unit's `lamp_wiring` + child anchors and `carElectrics.rewire()` moves the beams, glow cards, and active emissive channels automatically.

## Role-Named Materials (`23` materials)

`paint`, `carbon`, `trim_black`, `trim_gloss_black`, `glass`, `mirror_glass`, `metal_polished`, `chrome`, `leather`, `alcantara_red`, `accent_orange`, `decal_white`, `plate`, `screen`, `tyre`, `brake_disc`, `caliper`, `lamp_head`, `lamp_drl`, `lamp_lens`, `lamp_tail`, `lamp_reverse`, `lamp_indicator`.

## Authoring Replacement Parts

To swap any part (for example `front_bumper` or `wing`):

1. Export a GLB node using the same object name, `+Y` up / `-Z` forward, and origin placed at the part's mounting pivot (identity rotation and scale).
2. Assign role-named materials (such as `paint`, `carbon`, `trim_black`) so recoloring and hologram effects bind automatically.
3. Pass the loaded node into `car.swapPart(name, node)` (in `src/three/playground/loadPorscheModel.js`) or `api.current.swapCarPart(name, node)` (from `src/three/playground/useGarageScene.js`).
