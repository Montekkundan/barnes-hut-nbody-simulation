# Barnes-Hut N-Body Gravitational Simulator

O(n log n) Barnes–Hut gravitational simulation with an MPI backend and an interactive web demo.

## Quick Start

### Web Demo

View the live demo here:

```
https://lab.montek.dev/experiments/12.barnes-hut
```

### MPI Version

```bash
cd mpi
make
mpirun -n 4 ./nbody -i ../input/nb-100.txt -o output.txt -s 100 -t 0.5 -d 0.005
```

## Algorithm Snapshot

- Build a quadtree from all bodies each step.
- Use the MAC (`s / d < θ`) to approximate distant clusters by their center of mass.
- Integrate with a symplectic-style update (velocity Verlet form).

## Project Layout

- `mpi/` - C + MPI Barnes–Hut implementation
- `input/` - Sample input files
- `BLOG.md` - Full write-up and implementation notes

## Notes

- 2D domain is `[0, 4] × [0, 4]`.
- Bodies that leave the domain are marked with `mass = -1` and excluded from output counts.

## Known Limitations

- 2D only (quadtree); no 3D/octree support.

## Docs

- `BLOG.md`
- `mpi/README.md`
- `input/README.md`

## FAQ

**Why separate MPI (C) and Web implementations?**  
The MPI version is built for scale and benchmarking; the web demo is built for interactivity and teaching. They share the same algorithmic ideas but target different environments.

## License

MIT
