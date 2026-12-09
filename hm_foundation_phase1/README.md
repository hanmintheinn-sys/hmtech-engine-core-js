# HM Engine Block Foundation — Phase 1 (ES Modules)

Modular, lightweight ES-Module architecture for the **Engine Block Foundation** with pure-SI decoupled physics, customizable 3D sockets, Gear/Chain/Belt Teeth Solver, Click-to-Drill/Bore clearance solver, and Phase 2+ Module Lanes.

## Quick Run (Termux / Android / Desktop)
Because this project uses native browser **ES Modules** (`import`/`export`), serve the folder with any lightweight local HTTP server:

```bash
cd hm_foundation_phase1
python3 -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

## ES Module Architecture
- `src/core/units_adapter.js` — Boundary-only SI ↔ mm/bar/RPM/°C converter.
- `src/core/constants.js` — Option-A standard, SI Metal Alloy & Mount specs (zero hardcoded engine presets).
- `src/core/environment.js` — Gravity, atmospheric pressure/temperature, ideal gas air density $\rho$, floor plane.
- `src/core/kinematics_drive.js` — **Gear / Chain / Belt Teeth Solver** (center distance, auto idler, length/links, wrap angle, CW/CCW direction).
- `src/core/pipe_dynamics.js` — Pure SI Hagen-Poiseuille & Colebrook/Haaland pipe dynamics (oil, coolant, oil cooler, wet liner leaks).
- `src/core/physics_engine.js` — Pure SI rigid-body gravity, inertia tensor, mount spring-damper balance, firing vibration, stress & crash failure.
- `src/core/sockets_registry.js` — Customizable 3D Sockets & Connection Tool Chain.
- `src/core/drill_solver.js` — 5-rule engineering clearance guard for Bolt Holes, In-Block Cam/Balancer Bores, and Oil Cooler Pads.
- `src/core/history_clipboard.js` — Undo / Redo (`Ctrl+Z`/`Y`), Copy / Paste (`Ctrl+C`/`V`), Clear.
- `src/modules/lane_registry.js` — Plug-in **Module Lane API** (`window.HMFoundation.registerPartModule(type, builderFn, meta)`).
- `src/modules/block_foundation.js` — Phase 1 Block, Timing Gear Plate (`front`/`rear`/`both`/`none`), Wet Liner / Dry Sleeve + Seals, Caps, Mounts.
- `src/viewer/scene_controller.js` — Three.js r160 Studio Viewport, IBL, X-Ray, Cutaway, 3D animated drive wheels & pipe flow.
