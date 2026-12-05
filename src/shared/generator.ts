import { formatUtcDateForDay } from './dates.ts';
import {
  DIR_DELTAS,
  applyRotations,
  getInitialRotations,
  getRotatableIndices,
  getTileRotation,
  getTileStateCount,
  simulateCells,
  solveStageMinMoves,
  stepTile,
  withTileRotation,
} from './engine.ts';
import type {
  ColorMask,
  DailyTriplet,
  Dir,
  PrimaryColor,
  StageLabel,
  StagePuzzle,
  TileSpec,
} from './types.ts';

type Rng = () => number;

const createRng = (seed: number): Rng => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const randInt = (rng: Rng, min: number, maxInclusive: number): number => {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
};

const pickOne = <T>(rng: Rng, items: readonly T[]): T => {
  return items[Math.floor(rng() * items.length)]!;
};

const shuffle = <T>(rng: Rng, arr: T[]): T[] => {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
};

const ADJECTIVES = [
  'Refraction',
  'Dichroic',
  'Chromatic',
  'Obsidian',
  'Spectral',
  'Specular',
  'Caustic',
  'Harmonic',
  'Parallax',
  'Quartz',
  'Phase',
  'Zenith',
  'Lumen',
  'Solstice',
  'Meridian',
  'Aperture',
  'Resonant',
  'Astral',
];

const NOUNS = [
  'Gate',
  'Confluence',
  'Relay',
  'Horizon',
  'Lattice',
  'Beacon',
  'Axis',
  'Cascade',
  'Vault',
  'Prism',
  'Vector',
  'Sanctum',
  'Matrix',
  'Arc',
  'Corridor',
  'Nexus',
];

const getDailyTitle = (day: number): string => {
  const adj = ADJECTIVES[(day * 7 + 3) % ADJECTIVES.length]!;
  const noun = NOUNS[(day * 11 + 5) % NOUNS.length]!;
  return `${adj} ${noun}`;
};

const OPPOSITE_DIR: readonly Dir[] = [2, 3, 0, 1];
const PRIMARY_COLORS: readonly PrimaryColor[] = [1, 2, 4];

const findMirrorOrBendForTurn = (
  inDir: Dir,
  outDir: Dir,
  preferBend: boolean
): TileSpec | null => {
  const candidates: TileSpec[] = preferBend
    ? [
        { kind: 'bend', rot: 0 },
        { kind: 'bend', rot: 1 },
        { kind: 'bend', rot: 2 },
        { kind: 'bend', rot: 3 },
        { kind: 'mirror', rot: 0 },
        { kind: 'mirror', rot: 1 },
      ]
    : [
        { kind: 'mirror', rot: 0 },
        { kind: 'mirror', rot: 1 },
        { kind: 'bend', rot: 0 },
        { kind: 'bend', rot: 1 },
        { kind: 'bend', rot: 2 },
        { kind: 'bend', rot: 3 },
      ];

  for (const tile of candidates) {
    const outs = stepTile(tile, inDir);
    if (outs.length === 1 && outs[0] === outDir) {
      return tile;
    }
  }
  return null;
};

const findSplitterForSplit = (inDir: Dir, reflectOutDir: Dir): TileSpec | null => {
  for (const rot of [0, 1] as const) {
    const tile: TileSpec = { kind: 'splitter', rot };
    const outs = stepTile(tile, inDir);
    if (outs.includes(inDir) && outs.includes(reflectOutDir)) {
      return tile;
    }
  }
  return null;
};

type GridBuilder = {
  size: number;
  cells: TileSpec[];
  beamMask: Uint8Array;
};

const createBuilder = (size: number): GridBuilder => ({
  size,
  cells: Array.from({ length: size * size }, (): TileSpec => ({ kind: 'empty' })),
  beamMask: new Uint8Array(size * size),
});

const inBounds = (size: number, r: number, c: number): boolean =>
  r >= 0 && r < size && c >= 0 && c < size;

const idxOf = (size: number, r: number, c: number): number => r * size + c;

/**
 * Traces a forward ray path from (startR, startC) along an initial direction `startDir`,
 * turning at chosen pivot points to reach a target or join point.
 */
const carveForwardChain = (
  b: GridBuilder,
  startR: number,
  startC: number,
  startDir: Dir,
  turns: number,
  rng: Rng,
  allowBend: boolean,
  maxFourStateBudget: { remaining: number }
): { endR: number; endC: number; endDir: Dir } | null => {
  let r = startR;
  let c = startC;
  let dir = startDir;

  for (let t = 0; t <= turns; t++) {
    const isFinalLeg = t === turns;
    const minSteps = isFinalLeg ? 1 : 1;
    const maxSteps = b.size - 1;
    const candidates: number[] = [];

    for (let steps = minSteps; steps <= maxSteps; steps++) {
      const nr = r + DIR_DELTAS[dir]!.dr * steps;
      const nc = c + DIR_DELTAS[dir]!.dc * steps;
      if (!inBounds(b.size, nr, nc)) break;

      // Ensure intermediate cells are empty or safe crossings (only empty cells can cross)
      let ok = true;
      for (let s = 1; s < steps; s++) {
        const ir = r + DIR_DELTAS[dir]!.dr * s;
        const ic = c + DIR_DELTAS[dir]!.dc * s;
        const cell = b.cells[idxOf(b.size, ir, ic)]!;
        if (cell.kind !== 'empty') {
          ok = false;
          break;
        }
      }
      if (!ok) break;

      const dest = b.cells[idxOf(b.size, nr, nc)]!;
      if (dest.kind === 'empty' && b.beamMask[idxOf(b.size, nr, nc)] === 0) {
        candidates.push(steps);
      }
    }

    if (candidates.length === 0) return null;
    const chosenSteps = pickOne(rng, candidates);

    // Mark corridor
    for (let s = 1; s < chosenSteps; s++) {
      const ir = r + DIR_DELTAS[dir]!.dr * s;
      const ic = c + DIR_DELTAS[dir]!.dc * s;
      b.beamMask[idxOf(b.size, ir, ic)] = 1;
    }

    r += DIR_DELTAS[dir]!.dr * chosenSteps;
    c += DIR_DELTAS[dir]!.dc * chosenSteps;
    b.beamMask[idxOf(b.size, r, c)] = 1;

    if (isFinalLeg) {
      return { endR: r, endC: c, endDir: dir };
    }

    const perpDirs = shuffle(rng, [((dir + 1) % 4) as Dir, ((dir + 3) % 4) as Dir]);
    let turned = false;
    for (const nextDir of perpDirs) {
      const nr = r + DIR_DELTAS[nextDir]!.dr;
      const nc = c + DIR_DELTAS[nextDir]!.dc;
      if (!inBounds(b.size, nr, nc)) continue;
      const useBend = allowBend && maxFourStateBudget.remaining > 0 && rng() < 0.45;
      const tile = findMirrorOrBendForTurn(dir, nextDir, useBend);
      if (!tile) continue;
      if (getTileStateCount(tile) === 4) {
        maxFourStateBudget.remaining--;
      }
      b.cells[idxOf(b.size, r, c)] = tile;
      dir = nextDir;
      turned = true;
      break;
    }
    if (!turned) return null;
  }

  return null;
};

/**
 * Carves a path backward from an entry face of `(destR, destC)` to an emitter cell.
 * In forward travel, a beam exits the emitter, traverses turns, and enters `(destR, destC)`
 * travelling in direction `OPPOSITE_DIR[destEnterFace]`.
 */
const carveBackwardToEmitter = (
  b: GridBuilder,
  destR: number,
  destC: number,
  destEnterFace: Dir,
  turns: number,
  color: PrimaryColor,
  rng: Rng,
  allowBend: boolean,
  maxFourStateBudget: { remaining: number }
): boolean => {
  // We walk backward starting from (destR, destC) in direction `backDir = destEnterFace`
  let r = destR;
  let c = destC;
  let backDir = destEnterFace;

  const placedCoords: Array<{ r: number; c: number; tile: TileSpec }> = [];
  const markedBeams: number[] = [];

  for (let t = 0; t <= turns; t++) {
    const isFinalLeg = t === turns;
    const stepCandidates: number[] = [];

    for (let steps = 1; steps <= b.size - 1; steps++) {
      const nr = r + DIR_DELTAS[backDir]!.dr * steps;
      const nc = c + DIR_DELTAS[backDir]!.dc * steps;
      if (!inBounds(b.size, nr, nc)) break;

      let ok = true;
      for (let s = 1; s < steps; s++) {
        const ir = r + DIR_DELTAS[backDir]!.dr * s;
        const ic = c + DIR_DELTAS[backDir]!.dc * s;
        const idx = idxOf(b.size, ir, ic);
        if (b.cells[idx]!.kind !== 'empty' || markedBeams.includes(idx)) {
          ok = false;
          break;
        }
      }
      if (!ok) break;

      const destIdx = idxOf(b.size, nr, nc);
      if (
        b.cells[destIdx]!.kind === 'empty' &&
        b.beamMask[destIdx] === 0 &&
        !markedBeams.includes(destIdx)
      ) {
        stepCandidates.push(steps);
      }
    }

    if (stepCandidates.length === 0) return false;
    const steps = pickOne(rng, stepCandidates);

    for (let s = 1; s < steps; s++) {
      const ir = r + DIR_DELTAS[backDir]!.dr * s;
      const ic = c + DIR_DELTAS[backDir]!.dc * s;
      markedBeams.push(idxOf(b.size, ir, ic));
    }

    r += DIR_DELTAS[backDir]!.dr * steps;
    c += DIR_DELTAS[backDir]!.dc * steps;
    markedBeams.push(idxOf(b.size, r, c));

    if (isFinalLeg) {
      const emitDir = OPPOSITE_DIR[backDir]!;
      placedCoords.push({ r, c, tile: { kind: 'emitter', color, dir: emitDir } });
      for (const idx of markedBeams) b.beamMask[idx] = 1;
      for (const item of placedCoords) {
        b.cells[idxOf(b.size, item.r, item.c)] = item.tile;
      }
      return true;
    }

    const nextBackDirs = shuffle(rng, [
      ((backDir + 1) % 4) as Dir,
      ((backDir + 3) % 4) as Dir,
    ]);
    let turned = false;
    for (const nextBack of nextBackDirs) {
      const nr = r + DIR_DELTAS[nextBack]!.dr;
      const nc = c + DIR_DELTAS[nextBack]!.dc;
      if (!inBounds(b.size, nr, nc)) continue;

      const fwdInDir = OPPOSITE_DIR[nextBack]!;
      const fwdOutDir = OPPOSITE_DIR[backDir]!;
      const useBend = allowBend && maxFourStateBudget.remaining > 0 && rng() < 0.45;
      const tile = findMirrorOrBendForTurn(fwdInDir, fwdOutDir, useBend);
      if (!tile) continue;
      if (getTileStateCount(tile) === 4) {
        maxFourStateBudget.remaining--;
      }
      placedCoords.push({ r, c, tile });
      backDir = nextBack;
      turned = true;
      break;
    }
    if (!turned) return false;
  }

  return false;
};

const placeWalls = (b: GridBuilder, count: number, rng: Rng): void => {
  const emptyIndices: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    if (b.cells[i]!.kind === 'empty' && b.beamMask[i] === 0) {
      emptyIndices.push(i);
    }
  }
  const chosen = shuffle(rng, emptyIndices).slice(0, count);
  for (const idx of chosen) {
    b.cells[idx] = { kind: 'wall' };
  }
};

const scrambleAndVerify = (
  size: 5 | 6,
  stageIndex: 0 | 1 | 2,
  label: StageLabel,
  solvedCells: readonly TileSpec[],
  minMoves: number,
  maxMoves: number,
  rng: Rng
): StagePuzzle | null => {
  const solvedSim = simulateCells(size, solvedCells);
  if (!solvedSim.solved) return null;
  if (solvedSim.totalRotatables < 2) return null;
  if (solvedSim.activeRotatables !== solvedSim.totalRotatables) return null;

  const rotIndices = getRotatableIndices(solvedCells);
  if (rotIndices.length > 8) return null;

  // Scramble rotatable tiles away from their solution
  for (let scrambleTry = 0; scrambleTry < 4; scrambleTry++) {
    const scrambled = solvedCells.slice();
    let rotatedTiles = 0;

    for (const idx of rotIndices) {
      const tile = scrambled[idx]!;
      const states = getTileStateCount(tile);
      const solRot = getTileRotation(tile);
      // Bias toward rotating most tiles (100% for warmup, ~85% for larger)
      if (rotatedTiles < minMoves || rng() < 0.85) {
        const offset = randInt(rng, 1, states - 1);
        scrambled[idx] = withTileRotation(tile, (solRot + offset) % states);
        rotatedTiles++;
      }
    }

    const bfs = solveStageMinMoves(size, scrambled, 32768);
    if (!bfs.solvable) continue;
    if (bfs.optimalMoves < minMoves || bfs.optimalMoves > maxMoves) continue;

    // Ensure the BFS-optimal solution actively uses every rotatable tile
    const bfsCells = applyRotations(scrambled, rotIndices, bfs.solutionRotations);
    const bfsSim = simulateCells(size, bfsCells);
    if (!bfsSim.solved || bfsSim.activeRotatables !== bfsSim.totalRotatables) {
      continue;
    }

    return {
      stageIndex,
      label,
      size,
      par: bfs.optimalMoves,
      optimalMoves: bfs.optimalMoves,
      cells: scrambled,
    };
  }

  return null;
};

const buildWarmupCandidate = (rng: Rng): TileSpec[] | null => {
  const size = 5;
  const b = createBuilder(size);
  const colors = shuffle(rng, [...PRIMARY_COLORS]);
  const c1 = colors[0]!;
  const budget = { remaining: 2 };
  const variant = randInt(rng, 0, 2);

  if (variant === 0) {
    // Single emitter -> 3 turns (mirror/bend cascade) -> receiver
    const er = randInt(rng, 0, size - 1);
    const ec = randInt(rng, 0, size - 1);
    const validDirs = ([0, 1, 2, 3] as const).filter((d) => {
      const nr = er + DIR_DELTAS[d]!.dr;
      const nc = ec + DIR_DELTAS[d]!.dc;
      return inBounds(size, nr, nc);
    });
    const emitDir = pickOne(rng, validDirs);
    b.cells[idxOf(size, er, ec)] = { kind: 'emitter', color: c1, dir: emitDir };
    b.beamMask[idxOf(size, er, ec)] = 1;

    const turns = randInt(rng, 3, 4);
    const end = carveForwardChain(b, er, ec, emitDir, turns, rng, true, budget);
    if (!end) return null;
    b.cells[idxOf(size, end.endR, end.endC)] = { kind: 'receiver', target: c1 };
    placeWalls(b, randInt(rng, 2, 3), rng);
    return b.cells;
  }

  if (variant === 1) {
    // Emitter -> bend/mirror -> splitter -> 2 crystals
    const er = randInt(rng, 0, size - 1);
    const ec = randInt(rng, 0, size - 1);
    const validDirs = ([0, 1, 2, 3] as const).filter((d) =>
      inBounds(size, er + DIR_DELTAS[d]!.dr, ec + DIR_DELTAS[d]!.dc)
    );
    const emitDir = pickOne(rng, validDirs);
    b.cells[idxOf(size, er, ec)] = { kind: 'emitter', color: c1, dir: emitDir };
    b.beamMask[idxOf(size, er, ec)] = 1;

    const splitNode = carveForwardChain(b, er, ec, emitDir, 1, rng, true, budget);
    if (!splitNode) return null;

    const perpDirs = shuffle(rng, [
      ((splitNode.endDir + 1) % 4) as Dir,
      ((splitNode.endDir + 3) % 4) as Dir,
    ]);
    const reflDir = perpDirs[0]!;
    const splitter = findSplitterForSplit(splitNode.endDir, reflDir);
    if (!splitter) return null;
    b.cells[idxOf(size, splitNode.endR, splitNode.endC)] = splitter;

    const branch1 = carveForwardChain(
      b,
      splitNode.endR,
      splitNode.endC,
      splitNode.endDir,
      randInt(rng, 0, 1),
      rng,
      false,
      budget
    );
    if (!branch1) return null;
    b.cells[idxOf(size, branch1.endR, branch1.endC)] = { kind: 'receiver', target: c1 };

    const branch2 = carveForwardChain(
      b,
      splitNode.endR,
      splitNode.endC,
      reflDir,
      randInt(rng, 0, 1),
      rng,
      true,
      budget
    );
    if (!branch2) return null;
    b.cells[idxOf(size, branch2.endR, branch2.endC)] = { kind: 'receiver', target: c1 };

    placeWalls(b, randInt(rng, 2, 3), rng);
    return b.cells;
  }

  // Variant 2: Combiner mini-fusion (2 primary colors -> mixed crystal)
  const c2 = colors[1]!;
  const cr = randInt(rng, 1, size - 2);
  const cc = randInt(rng, 1, size - 2);
  const outDir = pickOne(rng, [0, 1, 2, 3] as const);
  b.cells[idxOf(size, cr, cc)] = { kind: 'combiner', rot: outDir };
  b.beamMask[idxOf(size, cr, cc)] = 1;

  const end = carveForwardChain(b, cr, cc, outDir, 0, rng, false, budget);
  if (!end) return null;
  b.cells[idxOf(size, end.endR, end.endC)] = { kind: 'receiver', target: c1 | c2 };

  const inFaces = shuffle(
    rng,
    ([0, 1, 2, 3] as const).filter((f) => f !== outDir)
  );
  if (!carveBackwardToEmitter(b, cr, cc, inFaces[0]!, 1, c1, rng, false, budget)) {
    return null;
  }
  if (!carveBackwardToEmitter(b, cr, cc, inFaces[1]!, 1, c2, rng, false, budget)) {
    return null;
  }

  placeWalls(b, randInt(rng, 2, 3), rng);
  return b.cells;
};

const buildCoreCandidate = (rng: Rng): TileSpec[] | null => {
  const size = 6;
  const b = createBuilder(size);
  const colors = shuffle(rng, [...PRIMARY_COLORS]);
  const c1 = colors[0]!;
  const c2 = colors[1]!;
  const budget = { remaining: 2 };
  const variant = randInt(rng, 0, 1);

  if (variant === 0) {
    // Combiner chromatic fusion with 1-2 turns per leg and optional post-combiner turn
    const cr = randInt(rng, 1, size - 2);
    const cc = randInt(rng, 1, size - 2);
    const outDir = pickOne(rng, [0, 1, 2, 3] as const);
    b.cells[idxOf(size, cr, cc)] = { kind: 'combiner', rot: outDir };
    b.beamMask[idxOf(size, cr, cc)] = 1;

    const end = carveForwardChain(
      b,
      cr,
      cc,
      outDir,
      randInt(rng, 0, 1),
      rng,
      true,
      budget
    );
    if (!end) return null;
    b.cells[idxOf(size, end.endR, end.endC)] = { kind: 'receiver', target: c1 | c2 };

    const inFaces = shuffle(
      rng,
      ([0, 1, 2, 3] as const).filter((f) => f !== outDir)
    );
    if (
      !carveBackwardToEmitter(
        b,
        cr,
        cc,
        inFaces[0]!,
        randInt(rng, 1, 2),
        c1,
        rng,
        true,
        budget
      )
    ) {
      return null;
    }
    if (
      !carveBackwardToEmitter(
        b,
        cr,
        cc,
        inFaces[1]!,
        randInt(rng, 1, 2),
        c2,
        rng,
        false,
        budget
      )
    ) {
      return null;
    }

    placeWalls(b, randInt(rng, 3, 5), rng);
    return b.cells;
  }

  // Variant 1: Splitter feeds primary crystal + routes into mixed dual-input crystal
  const txR = randInt(rng, 1, size - 2);
  const txC = randInt(rng, 1, size - 2);
  const mixReceiverFaces = shuffle(rng, [0, 1, 2, 3] as const);
  b.cells[idxOf(size, txR, txC)] = { kind: 'receiver', target: c1 | c2 };
  b.beamMask[idxOf(size, txR, txC)] = 1;

  if (
    !carveBackwardToEmitter(
      b,
      txR,
      txC,
      mixReceiverFaces[0]!,
      randInt(rng, 1, 2),
      c1,
      rng,
      true,
      budget
    )
  ) {
    return null;
  }

  // Second leg splits along the way to light a second pure c2 crystal
  const splitR = txR + DIR_DELTAS[mixReceiverFaces[1]!]!.dr;
  const splitC = txC + DIR_DELTAS[mixReceiverFaces[1]!]!.dc;
  if (!inBounds(size, splitR, splitC)) return null;
  if (b.cells[idxOf(size, splitR, splitC)]!.kind !== 'empty') return null;
  if (b.beamMask[idxOf(size, splitR, splitC)] !== 0) return null;

  const intoCrystalDir = OPPOSITE_DIR[mixReceiverFaces[1]!]!;
  const sideDirs = shuffle(rng, [
    ((intoCrystalDir + 1) % 4) as Dir,
    ((intoCrystalDir + 3) % 4) as Dir,
  ]);
  const sideDir = sideDirs[0]!;
  const splitter = findSplitterForSplit(intoCrystalDir, sideDir);
  if (!splitter) return null;
  b.cells[idxOf(size, splitR, splitC)] = splitter;
  b.beamMask[idxOf(size, splitR, splitC)] = 1;

  if (
    !carveBackwardToEmitter(
      b,
      splitR,
      splitC,
      OPPOSITE_DIR[intoCrystalDir]!,
      randInt(rng, 1, 2),
      c2,
      rng,
      true,
      budget
    )
  ) {
    return null;
  }

  const sideCrystal = carveForwardChain(
    b,
    splitR,
    splitC,
    sideDir,
    randInt(rng, 1, 2),
    rng,
    false,
    budget
  );
  if (!sideCrystal) return null;
  b.cells[idxOf(size, sideCrystal.endR, sideCrystal.endC)] = {
    kind: 'receiver',
    target: c2,
  };

  placeWalls(b, randInt(rng, 3, 5), rng);
  return b.cells;
};

const buildMasterCandidate = (rng: Rng): TileSpec[] | null => {
  const size = 6;
  const b = createBuilder(size);
  const colors = shuffle(rng, [...PRIMARY_COLORS]);
  const c1 = colors[0]!;
  const c2 = colors[1]!;
  const c3 = colors[2]!;
  const budget = { remaining: 2 }; // Plus 1 combiner = max 3 four-state tiles
  const variant = randInt(rng, 0, 1);

  if (variant === 0) {
    // Master Topology A: Combiner (c1 + c2 -> Mix) -> Splitter -> (Crystal Mix) + (meets c3 at Prism White Crystal!)
    const cr = randInt(rng, 1, size - 2);
    const cc = randInt(rng, 1, size - 2);
    const outDir = pickOne(rng, [0, 1, 2, 3] as const);
    b.cells[idxOf(size, cr, cc)] = { kind: 'combiner', rot: outDir };
    b.beamMask[idxOf(size, cr, cc)] = 1;

    const splitNode = carveForwardChain(b, cr, cc, outDir, 0, rng, false, budget);
    if (!splitNode) return null;

    const sideDirs = shuffle(rng, [
      ((splitNode.endDir + 1) % 4) as Dir,
      ((splitNode.endDir + 3) % 4) as Dir,
    ]);
    const reflDir = sideDirs[0]!;
    const splitter = findSplitterForSplit(splitNode.endDir, reflDir);
    if (!splitter) return null;
    b.cells[idxOf(size, splitNode.endR, splitNode.endC)] = splitter;

    // Straight branch -> Mixed Crystal (c1 | c2)
    const mixEnd = carveForwardChain(
      b,
      splitNode.endR,
      splitNode.endC,
      splitNode.endDir,
      randInt(rng, 1, 2),
      rng,
      false,
      budget
    );
    if (!mixEnd) return null;
    b.cells[idxOf(size, mixEnd.endR, mixEnd.endC)] = {
      kind: 'receiver',
      target: c1 | c2,
    };

    // Reflected branch -> Prism White Crystal (c1 | c2 | c3) joined by Emitter c3
    const whiteEnd = carveForwardChain(
      b,
      splitNode.endR,
      splitNode.endC,
      reflDir,
      randInt(rng, 1, 2),
      rng,
      true,
      budget
    );
    if (!whiteEnd) return null;
    const whiteTargetMask: ColorMask = 7;
    b.cells[idxOf(size, whiteEnd.endR, whiteEnd.endC)] = {
      kind: 'receiver',
      target: whiteTargetMask,
    };

    const occupiedFace = OPPOSITE_DIR[whiteEnd.endDir]!;
    const freeFaces = shuffle(
      rng,
      ([0, 1, 2, 3] as const).filter((f) => f !== occupiedFace)
    );
    if (
      !carveBackwardToEmitter(
        b,
        whiteEnd.endR,
        whiteEnd.endC,
        freeFaces[0]!,
        randInt(rng, 1, 2),
        c3,
        rng,
        false,
        budget
      )
    ) {
      return null;
    }

    const inFaces = shuffle(
      rng,
      ([0, 1, 2, 3] as const).filter((f) => f !== outDir)
    );
    if (
      !carveBackwardToEmitter(
        b,
        cr,
        cc,
        inFaces[0]!,
        randInt(rng, 1, 2),
        c1,
        rng,
        true,
        budget
      )
    ) {
      return null;
    }
    if (
      !carveBackwardToEmitter(
        b,
        cr,
        cc,
        inFaces[1]!,
        randInt(rng, 1, 2),
        c2,
        rng,
        false,
        budget
      )
    ) {
      return null;
    }

    placeWalls(b, randInt(rng, 4, 6), rng);
    return b.cells;
  }

  // Master Topology B: Combiner fuses all 3 colors (or 2 + 1 splitter) into Prism White + Pure Crystal
  const cr = randInt(rng, 1, size - 2);
  const cc = randInt(rng, 1, size - 2);
  const outDir = pickOne(rng, [0, 1, 2, 3] as const);
  b.cells[idxOf(size, cr, cc)] = { kind: 'combiner', rot: outDir };
  b.beamMask[idxOf(size, cr, cc)] = 1;

  const end = carveForwardChain(
    b,
    cr,
    cc,
    outDir,
    randInt(rng, 1, 2),
    rng,
    true,
    budget
  );
  if (!end) return null;
  b.cells[idxOf(size, end.endR, end.endC)] = { kind: 'receiver', target: 7 };

  const inFaces = shuffle(
    rng,
    ([0, 1, 2, 3] as const).filter((f) => f !== outDir)
  );
  if (
    !carveBackwardToEmitter(
      b,
      cr,
      cc,
      inFaces[0]!,
      randInt(rng, 1, 2),
      c1,
      rng,
      true,
      budget
    )
  ) {
    return null;
  }
  if (
    !carveBackwardToEmitter(
      b,
      cr,
      cc,
      inFaces[1]!,
      randInt(rng, 1, 2),
      c2,
      rng,
      false,
      budget
    )
  ) {
    return null;
  }
  if (
    !carveBackwardToEmitter(
      b,
      cr,
      cc,
      inFaces[2]!,
      randInt(rng, 1, 2),
      c3,
      rng,
      false,
      budget
    )
  ) {
    return null;
  }

  placeWalls(b, randInt(rng, 4, 6), rng);
  return b.cells;
};

const generateStage = (day: number, stageIndex: 0 | 1 | 2): StagePuzzle => {
  const size: 5 | 6 = stageIndex === 0 ? 5 : 6;
  const label: StageLabel =
    stageIndex === 0 ? 'Warmup' : stageIndex === 1 ? 'Core' : 'Master';
  const minMoves = stageIndex === 0 ? 2 : stageIndex === 1 ? 4 : 6;
  const maxMoves = stageIndex === 0 ? 5 : stageIndex === 1 ? 8 : 11;

  for (let attempt = 0; attempt < 2500; attempt++) {
    const seed = ((day * 7919 + stageIndex * 104729 + attempt * 3571 + 9187) >>> 0);
    const rng = createRng(seed);
    const candidate =
      stageIndex === 0
        ? buildWarmupCandidate(rng)
        : stageIndex === 1
          ? buildCoreCandidate(rng)
          : buildMasterCandidate(rng);
    if (!candidate) continue;

    const verified = scrambleAndVerify(
      size,
      stageIndex,
      label,
      candidate,
      minMoves,
      maxMoves,
      rng
    );
    if (verified) return verified;
  }

  throw new Error(`Failed to generate stage ${stageIndex} for day ${day}`);
};

const dailyCache = new Map<number, DailyTriplet>();

export const getDailyTriplet = (day: number): DailyTriplet => {
  const cached = dailyCache.get(day);
  if (cached) return cached;

  const s0 = generateStage(day, 0);
  const s1 = generateStage(day, 1);
  const s2 = generateStage(day, 2);

  const triplet: DailyTriplet = {
    day,
    dateUtc: formatUtcDateForDay(day),
    title: getDailyTitle(day),
    stages: [s0, s1, s2],
  };
  dailyCache.set(day, triplet);
  return triplet;
};

export const getStageInitialRotations = (stage: StagePuzzle): number[] => {
  return getInitialRotations(stage.cells);
};
