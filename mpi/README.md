# MPI Barnes–Hut Implementation

High-performance parallel N-body simulator using MPI and a 2D Barnes–Hut quadtree.

## Requirements

- MPI implementation (MPICH or OpenMPI)
- C compiler (GCC or Clang)
- Make

### Notes by OS

Linux (Ubuntu/Debian style):
- `sudo apt install mpich`

macOS (Homebrew):
- `brew install mpich`
- Ensure Xcode Command Line Tools are installed (`xcode-select --install`).

## Build

```bash
make
make clean
```

## Run

```bash
mpirun -n <processes> ./nbody -i <input> -o <output> -s <steps> -t <theta> -d <dt>
```

## Web Demo

For the interactive demo, see:

```
https://lab.montek.dev/experiments/12.barnes-hut
```

## Input Format

```
<number_of_bodies>
<index> <x> <y> <mass> <vx> <vy>
<index> <x> <y> <mass> <vx> <vy>
...
```

## Output Format

```
<number_of_active_bodies>
<index> <x> <y> <mass> <vx> <vy>
...
```

Bodies that leave the domain `[0, 4] × [0, 4]` are marked with `mass = -1` and omitted from the active count.

## File Map

- `nbody.c` - simulation and MPI runtime
- `Makefile` - build targets

## Defaults

- **G** = 0.0001
- **rlimit** = 0.03
- **Domain** = `[0, 4] × [0, 4]`

## Help

```bash
./nbody --help
```
