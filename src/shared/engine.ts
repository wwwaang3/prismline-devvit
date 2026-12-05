import type {
  CellBeams,
  ColorMask,
  Dir,
  SimulationResult,
  StagePuzzle,
  TileSpec,
} from './types.ts';

export const DIR_DELTAS: readonly { dr: number; dc: number }[] = [
  { dr: -1, dc: 0 }, // 0: North
  { dr: 0, dc: 1 }, // 1: East
  { dr: 1, dc: 0 }, // 2: South
  { dr: 0, dc: -1 }, // 3: West
];

export const COLOR_HEX: Record<number, string> = {
  1: '#22d3ee', // Cyan
  2: '#fbbf24', // Amber
  3: '#34d399', // Emerald (Cyan + Amber)
  4: '#f472b6', // Magenta
  5: '#a78bfa', // Violet (Cyan + Magenta)
  6: '#fb7185', // Coral (Amber + Magenta)
  7: '#f8fafc', // Prism White (Cyan + Amber + Magenta)
};

export const COLOR_NAME: Record<number, string> = {
  1: 'Cyan',
  2: 'Amber',
  3: 'Emerald',
  4: 'Magenta',
  5: 'Violet',
  6: 'Coral',
  7: 'Prism',
};

export const COLOR_SHORT: Record<number, string> = {
  1: 'C',
  2: 'A',
  3: 'C+A',
  4: 'M',
  5: 'C+M',
  6: 'A+M',
  7: 'ALL',
};

export const getTileStateCount = (tile: TileSpec): number => {
  switch (tile.kind) {
    case 'mirror':
    case 'splitter':
      return 2;
    case 'bend':
    case 'combiner':
      return 4;
    default:
      return 0;
  }
};

export const getTileRotation = (tile: TileSpec): number => {
  switch (tile.kind) {
    case 'mirror':
    case 'splitter':
    case 'bend':
    case 'combiner':
      return tile.rot;
    default:
      return 0;
  }
};

export const withTileRotation = (tile: TileSpec, rot: number): TileSpec => {
  switch (tile.kind) {
    case 'mirror':
      return { kind: 'mirror', rot: (((rot % 2) + 2) % 2) as 0 | 1 };
    case 'splitter':
      return { kind: 'splitter', rot: (((rot % 2) + 2) % 2) as 0 | 1 };
    case 'bend':
      return { kind: 'bend', rot: (((rot % 4) + 4) % 4) as Dir };
    case 'combiner':
      return { kind: 'combiner', rot: (((rot % 4) + 4) % 4) as Dir };
    default:
      return tile;
  }
};

export const getRotatableIndices = (cells: readonly TileSpec[]): number[] => {
  const indices: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell && getTileStateCount(cell) > 0) {
      indices.push(i);
    }
  }
  return indices;
};

export const getInitialRotations = (cells: readonly TileSpec[]): number[] => {
  const rots: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell && getTileStateCount(cell) > 0) {
      rots.push(getTileRotation(cell));
    }
  }
  return rots;
};

export const applyRotations = (
  cells: readonly TileSpec[],
  rotatableIndices: readonly number[],
  rotations: readonly number[]
): TileSpec[] => {
  const next = cells.slice();
  for (let i = 0; i < rotatableIndices.length; i++) {
    const cellIdx = rotatableIndices[i];
    const rot = rotations[i];
    if (cellIdx === undefined || rot === undefined) continue;
    const base = next[cellIdx];
    if (base) {
      next[cellIdx] = withTileRotation(base, rot);
    }
  }
  return next;
};

export const mirrorReflect = (inDir: Dir, rot: 0 | 1): Dir => {
  // rot=0 ('/'): N<->E (0<->1), S<->W (2<->3) => inDir ^ 1
  // rot=1 ('\'): N<->W (0<->3), E<->S (1<->2) => 3 - inDir
  return (rot === 0 ? inDir ^ 1 : 3 - inDir) as Dir;
};

/**
 * Computes outgoing beam directions when a ray travelling in direction `inDir`
 * enters `tile`.
 */
export const stepTile = (tile: TileSpec, inDir: Dir): Dir[] => {
  switch (tile.kind) {
    case 'empty':
      return [inDir];
    case 'wall':
    case 'emitter':
    case 'receiver':
      return [];
    case 'mirror':
      return [mirrorReflect(inDir, tile.rot)];
    case 'splitter':
      return [inDir, mirrorReflect(inDir, tile.rot)];
    case 'bend': {
      const f1 = tile.rot;
      const f2 = ((tile.rot + 1) % 4) as Dir;
      const enterSide = ((inDir + 2) % 4) as Dir;
      if (enterSide === f1) return [f2];
      if (enterSide === f2) return [f1];
      return [];
    }
    case 'combiner': {
      const enterSide = ((inDir + 2) % 4) as Dir;
      if (enterSide !== tile.rot) return [tile.rot];
      return [];
    }
  }
};

/**
 * Deterministic fixed-point ray tracer.
 * Uses bitwise propagation over (row, col, dir) so cycles terminate in bounded steps
 * and additive color combinations are completely order-independent.
 */
export const simulateCells = (
  size: number,
  cells: readonly TileSpec[]
): SimulationResult => {
  const total = size * size;
  const inEdges = new Uint8Array(total * 4);
  const outEdges = new Uint8Array(total * 4);
  const received = new Uint8Array(total);

  // Queue packs: (cellIdx << 5) | (dir << 3) | colorMask
  const queueIdx: number[] = [];
  const queueDir: Dir[] = [];
  const queueColor: ColorMask[] = [];

  for (let idx = 0; idx < total; idx++) {
    const tile = cells[idx];
    if (!tile || tile.kind !== 'emitter') continue;
    const r = Math.floor(idx / size);
    const c = idx % size;
    const d = tile.dir;
    const emitOffset = idx * 4 + d;
    outEdges[emitOffset] = (outEdges[emitOffset] ?? 0) | tile.color;
    const delta = DIR_DELTAS[d];
    if (!delta) continue;
    const nr = r + delta.dr;
    const nc = c + delta.dc;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      queueIdx.push(nr * size + nc);
      queueDir.push(d);
      queueColor.push(tile.color);
    }
  }

  let head = 0;
  while (head < queueIdx.length) {
    const idx = queueIdx[head]!;
    const inDir = queueDir[head]!;
    const color = queueColor[head]!;
    head++;

    const edgeOffset = idx * 4 + inDir;
    const prevIn = inEdges[edgeOffset] ?? 0;
    const added = color & ~prevIn;
    if (added === 0) continue;
    inEdges[edgeOffset] = prevIn | added;

    const tile = cells[idx];
    if (!tile) continue;

    if (tile.kind === 'receiver') {
      received[idx] = (received[idx] ?? 0) | added;
      continue;
    }

    const outDirs = stepTile(tile, inDir);
    if (outDirs.length === 0) continue;

    const r = Math.floor(idx / size);
    const c = idx % size;

    for (let k = 0; k < outDirs.length; k++) {
      const outD = outDirs[k]!;
      const outOffset = idx * 4 + outD;
      const prevOut = outEdges[outOffset] ?? 0;
      const outAdded = added & ~prevOut;
      if (outAdded === 0) continue;
      outEdges[outOffset] = prevOut | outAdded;

      const delta = DIR_DELTAS[outD];
      if (!delta) continue;
      const nr = r + delta.dr;
      const nc = c + delta.dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        queueIdx.push(nr * size + nc);
        queueDir.push(outD);
        queueColor.push(outAdded);
      }
    }
  }

  const cellBeams: CellBeams[] = new Array(total);
  let totalReceivers = 0;
  let solvedReceivers = 0;
  let totalRotatables = 0;
  let activeRotatables = 0;

  for (let idx = 0; idx < total; idx++) {
    const base = idx * 4;
    const inTuple: [ColorMask, ColorMask, ColorMask, ColorMask] = [
      inEdges[base] ?? 0,
      inEdges[base + 1] ?? 0,
      inEdges[base + 2] ?? 0,
      inEdges[base + 3] ?? 0,
    ];
    const outTuple: [ColorMask, ColorMask, ColorMask, ColorMask] = [
      outEdges[base] ?? 0,
      outEdges[base + 1] ?? 0,
      outEdges[base + 2] ?? 0,
      outEdges[base + 3] ?? 0,
    ];
    const rec = received[idx] ?? 0;
    cellBeams[idx] = { inEdges: inTuple, outEdges: outTuple, received: rec };

    const tile = cells[idx];
    if (!tile) continue;
    if (tile.kind === 'receiver') {
      totalReceivers++;
      if (rec === tile.target) {
        solvedReceivers++;
      }
    } else if (getTileStateCount(tile) > 0) {
      totalRotatables++;
      if ((outTuple[0] | outTuple[1] | outTuple[2] | outTuple[3]) > 0) {
        activeRotatables++;
      }
    }
  }

  return {
    solved: totalReceivers > 0 && solvedReceivers === totalReceivers,
    solvedReceivers,
    totalReceivers,
    cellBeams,
    activeRotatables,
    totalRotatables,
  };
};

export const simulateStage = (
  stage: StagePuzzle,
  rotations?: readonly number[]
): SimulationResult => {
  if (!rotations) {
    return simulateCells(stage.size, stage.cells);
  }
  const rotIndices = getRotatableIndices(stage.cells);
  const patched = applyRotations(stage.cells, rotIndices, rotations);
  return simulateCells(stage.size, patched);
};

export type BfsSolveResult = {
  solvable: boolean;
  optimalMoves: number;
  solutionRotations: number[];
  exploredStates: number;
};

/**
 * Exact minimum clockwise-tap BFS solver for a StagePuzzle.
 */
export const solveStageMinMoves = (
  size: number,
  cells: readonly TileSpec[],
  maxStates = 65536
): BfsSolveResult => {
  const rotIndices = getRotatableIndices(cells);
  const count = rotIndices.length;

  const radices = new Uint8Array(count);
  const initRots = new Uint8Array(count);
  const strides = new Int32Array(count);

  let totalStates = 1;
  for (let i = 0; i < count; i++) {
    const idx = rotIndices[i]!;
    const tile = cells[idx]!;
    const rad = getTileStateCount(tile);
    radices[i] = rad;
    initRots[i] = getTileRotation(tile);
    strides[i] = totalStates;
    totalStates *= rad;
    if (totalStates > maxStates) {
      return {
        solvable: false,
        optimalMoves: -1,
        solutionRotations: [],
        exploredStates: 0,
      };
    }
  }

  let initState = 0;
  for (let i = 0; i < count; i++) {
    initState += initRots[i]! * strides[i]!;
  }

  const visited = new Uint8Array(totalStates);
  const dist = new Int16Array(totalStates);
  const queue = new Int32Array(totalStates);

  visited[initState] = 1;
  dist[initState] = 0;
  queue[0] = initState;

  let qHead = 0;
  let qTail = 1;

  const workingCells = cells.slice();
  const currentRots = new Uint8Array(count);

  while (qHead < qTail) {
    const state = queue[qHead++]!;
    const d = dist[state]!;

    // Decode state into workingCells
    let tmp = state;
    for (let i = 0; i < count; i++) {
      const rad = radices[i]!;
      const rVal = tmp % rad;
      tmp = (tmp - rVal) / rad;
      currentRots[i] = rVal;
      const cellIdx = rotIndices[i]!;
      workingCells[cellIdx] = withTileRotation(cells[cellIdx]!, rVal);
    }

    const sim = simulateCells(size, workingCells);
    if (sim.solved) {
      return {
        solvable: true,
        optimalMoves: d,
        solutionRotations: Array.from(currentRots),
        exploredStates: qHead,
      };
    }

    // Expand one clockwise rotation per rotatable tile
    for (let i = 0; i < count; i++) {
      const rad = radices[i]!;
      const cur = currentRots[i]!;
      const nextRot = cur + 1 === rad ? 0 : cur + 1;
      const nextState = state + (nextRot - cur) * strides[i]!;
      if (visited[nextState] === 0) {
        visited[nextState] = 1;
        dist[nextState] = d + 1;
        queue[qTail++] = nextState;
      }
    }
  }

  return {
    solvable: false,
    optimalMoves: -1,
    solutionRotations: [],
    exploredStates: qHead,
  };
};

/**
 * Computes minimum clockwise rotation moves required to transition from `initialRots`
 * to `finalRots` given the tile state counts in `cells`.
 */
export const computeMinimumRotationMoves = (
  cells: readonly TileSpec[],
  finalRots: readonly number[]
): number | null => {
  const rotIndices = getRotatableIndices(cells);
  if (rotIndices.length !== finalRots.length) return null;

  let sum = 0;
  for (let i = 0; i < rotIndices.length; i++) {
    const cellIdx = rotIndices[i]!;
    const tile = cells[cellIdx]!;
    const states = getTileStateCount(tile);
    const init = getTileRotation(tile);
    const target = finalRots[i];
    if (target === undefined || !Number.isInteger(target) || target < 0 || target >= states) {
      return null;
    }
    sum += (target - init + states) % states;
  }
  return sum;
};

export const calculateStars = (totalMoves: number, totalPar: number): 1 | 2 | 3 => {
  if (totalMoves <= totalPar) return 3;
  if (totalMoves <= totalPar + 3) return 2;
  return 1;
};

/**
 * Generates a spoiler-free visual summary grid for Reddit comment sharing.
 */
export const formatShareCommentText = (params: {
  day: number;
  stars: 1 | 2 | 3;
  totalMoves: number;
  totalPar: number;
  stageMoves: readonly [number, number, number];
  stagePars: readonly [number, number, number];
  streak?: number;
  username?: string;
}): string => {
  const starGlyphs = '★'.repeat(params.stars) + '☆'.repeat(3 - params.stars);
  const stageGlyphs = params.stageMoves.map((m, idx) => {
    const p = params.stagePars[idx] ?? m;
    if (m <= p) return '🟩';
    if (m <= p + 2) return '🟨';
    return '🟧';
  });

  const streakSuffix =
    params.streak && params.streak > 1 ? ` | 🔥 ${params.streak}-day streak` : '';
  const playerPrefix =
    params.username && params.username !== 'anonymous' ? `u/${params.username} — ` : '';

  return [
    `**PRISMLINE Day #${params.day}** | ${starGlyphs} | ${params.totalMoves}/${params.totalPar} moves${streakSuffix}`,
    `${playerPrefix}${stageGlyphs.join('')} (Warmup ${params.stageMoves[0]}/${params.stagePars[0]} · Core ${params.stageMoves[1]}/${params.stagePars[1]} · Master ${params.stageMoves[2]}/${params.stagePars[2]})`,
    `Zero spoilers — tap the post above to route today's prisms!`,
  ].join('\n');
};
