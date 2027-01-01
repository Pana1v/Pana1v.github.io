# Loop studio

Films the seamless loops on the site. Nothing in this folder ships: visitors only get the videos in `public/loops`.

- `kit.ts`: the engine. Scenes push solids, lines and dots each frame; one shared pass draws white ink on black.
- `scenes/NAME.ts`: one project each. Exports `{ seconds, limits?, build(w) }`, where `build` returns `draw(u)` for `u` in 0..1.
- `models/`: real robots and solved joint motion, made by `bake_models.py`. Licences are in `models/LICENSES.md`.
  The mesh files are not in git. To rebuild them, download these into one folder and run the command at the top of `bake_models.py`:
  `men` (google-deepmind/mujoco_menagerie), `jackal` (jackal/jackal), `tb3` (ROBOTIS-GIT/turtlebot3), `hand/left.glb` and `hand/right.glb`
  (npm `@webxr-input-profiles/assets`, generic-hand), `basement.png` (Pana1v/ros-amr-phoenix, `media/basement_0_map.png`), plus a BARN world table.
- `board.html`: watch any scene live at http://127.0.0.1:4400/render/board.html (`npx vite --host 127.0.0.1 --port 4400`).
- `film.py`: `stats` (framing numbers), `seam` (does the loop close), `film` (write the video).

## Rules for a scene

1. **It explains one project.** Someone who knows the field should name the method without any text. Draw the real algorithm (real ray casting, real FFT, real pose graph), not a decoration.
2. **No text or digits** in the picture.
3. **The loop closes.** `draw(1)` equals `draw(0)`, camera included. Use `sin(TAU * u * integer)`, `fract(u + offset)`, and things that fade or sink before they reset. Repeatable randomness only: `hash(i, k)`.
4. **3D and close.** Low three-quarter camera with a slow sway, strong foreground, depth fading into black. Never top-down.
5. **Detail.** Build machines from many parts: bolts, fins, ribs, cables, bevels, wheels with treads, sensor windows. Two or three sizes of detail everywhere.
6. **One subject.** It fills 70 to 90% of the frame and is the brightest thing. Supporting layers are dimmer (alpha 0.15 to 0.5). Not everything moves at once.
7. **Black background.** Floors are dark (tone 0.1 to 0.2). Tones: 0.15 rubber, 0.45 metal, 0.85 white shell.

## Robots available

`Robot.load(w, name, count)`, then `robot.draw(rootMatrix, sample(robot.move(key).q, u))`. Arms stand at their root, z up, reaching towards +x.

| name | moves (each has `q` and the tool path `tip`, in the arm's own frame) |
|---|---|
| `yam` | `trace`, `foldL`, `foldR` |
| `so101` | `stack` (`a`, `b`: pick and place spots) |
| `ur5e` (no gripper: tip is the flange, pointing down) | `cup` (tool 0.2 m long), `plug` (`ports`), `tour` (`obj`, `bins`, `to`, `order`, `cost`) |
| `panda` (fingers are joints 7 and 8, 0 to 0.04) | `peg`, `pick` (`a`, `b`) |
| `xarm7` | `pour` (`tilt`: add `tilt * 1.9` to joint 6) |
| `iiwa` | `polish` (`dome`: x, y, z, radius) |
| `gen3` | `trace` |
| `jackal` | no joints. `part(0, m)` body, `part(1, m)` wheel; wheels at x ±0.131, y ±0.188, z 0.0345, radius 0.098, ground at z -0.0655 |
| `burger` (TurtleBot3) | `part(0, m)` body, `part(1, m)` wheel; wheels at y ±0.08, z 0.033, radius 0.033 |

`hand-left.glb` and `hand-right.glb` are rigged human hands with WebXR joint names (`index-finger-tip`, ...). `barn.json` is a real BARN world (`L`, `r`, `cyl`, `path`, tiles along y with period `L`). `basement.json` is the occupancy grid mapped by the thesis robot (`w`, `h`, `runs` of `[x, length, y]` wall cells).
