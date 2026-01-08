# Web Demo

Interactive Barnes–Hut N-body simulation in the browser (Next.js + TypeScript + Canvas).

## Run Locally

```bash
bun install
bun dev
```

Open http://localhost:3000

## Controls

- Space: Play/Pause
- R: Reset
- Q: Toggle quadtree overlay
- T: Toggle trails
- Metrics button: show tree depth + step time

## How it Works (Short)

- Pure TypeScript Barnes–Hut implementation (does not call the C/MPI code).
- Quadtree is rebuilt each step; MAC controls approximation.
- Velocity Verlet-style integration for stability.

## File Map

- `app/page.tsx` - canvas rendering and UI
- `lib/simulation.ts` - simulation loop + presets
- `lib/quadtree.ts` - Barnes–Hut tree and MAC
- `lib/body.ts` - forces, integration, trails

## Notes

- The simulation uses the same constants as the MPI version (G = 0.0001, rlimit = 0.03).
- Presets are tuned for interactive use (roughly 100–500 bodies).
