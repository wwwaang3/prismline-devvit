import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStars,
  computeMinimumRotationMoves,
  formatShareCommentText,
  simulateCells,
  simulateStage,
  solveStageMinMoves,
} from './engine.ts';
import { getDailyTriplet } from './generator.ts';
import { TOTAL_ARCHIVE_DAYS, getUtcDayNumber } from './dates.ts';
import type { TileSpec } from './types.ts';

describe('PRISMLINE Optical Engine & Conservation Laws', () => {
  it('terminates cleanly on closed mirror/splitter cycles without infinite loops', () => {
    // 4x4 closed loop of 4 splitters bouncing Cyan endlessly in a square
    const cycleCells: TileSpec[] = [
      { kind: 'splitter', rot: 0 }, // (0,0) '/' : N->E, W->S
      { kind: 'splitter', rot: 1 }, // (0,1) '\' : E->S, N->W
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'splitter', rot: 1 }, // (1,0) '\' : W->N, S->E
      { kind: 'splitter', rot: 0 }, // (1,1) '/' : S->W, E->N
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'emitter', color: 1, dir: 0 }, // (2,0) shoots N into (1,0)
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'receiver', target: 1 }, // (3,3)
    ];

    const sim = simulateCells(4, cycleCells);
    assert.equal(sim.solved, false);
    // Splitter at (0,1) receives Cyan from West (dir 1) and outputs both E (dir 1) and S (dir 2)
    assert.equal(sim.cellBeams[1]!.inEdges[1], 1);
    assert.equal(sim.cellBeams[1]!.outEdges[1], 1);
    assert.equal(sim.cellBeams[1]!.outEdges[2], 1);
  });

  it('conserves exact additive color channels through mirror, bend, splitter, combiner, and receiver', () => {
    // 3x3 test: Cyan(E) from (1,0) + Amber(S) from (0,1) -> Combiner(E) at (1,1) -> Emerald receiver at (1,2)
    const cells: TileSpec[] = [
      { kind: 'empty' },
      { kind: 'emitter', color: 2, dir: 2 }, // (0,1) Amber S
      { kind: 'empty' },
      { kind: 'emitter', color: 1, dir: 1 }, // (1,0) Cyan E
      { kind: 'combiner', rot: 1 }, // (1,1) Combiner -> E
      { kind: 'receiver', target: 3 }, // (1,2) Emerald (C+A)
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
    ];
    const sim = simulateCells(3, cells);
    assert.equal(sim.solved, true);
    assert.equal(sim.cellBeams[4]!.inEdges[1], 1); // Cyan from W travelling E
    assert.equal(sim.cellBeams[4]!.inEdges[2], 2); // Amber from N travelling S
    assert.equal(sim.cellBeams[4]!.outEdges[1], 3); // Combined Emerald exiting E
    assert.equal(sim.cellBeams[5]!.received, 3);
  });

  it('enforces exact color match (rejects overloaded crystal)', () => {
    const cells: TileSpec[] = [
      { kind: 'empty' },
      { kind: 'emitter', color: 2, dir: 2 },
      { kind: 'empty' },
      { kind: 'emitter', color: 1, dir: 1 },
      { kind: 'combiner', rot: 1 },
      { kind: 'receiver', target: 1 }, // Wants ONLY Cyan, receives Emerald (3)
      { kind: 'empty' },
      { kind: 'empty' },
      { kind: 'empty' },
    ];
    const sim = simulateCells(3, cells);
    assert.equal(sim.solved, false);
    assert.equal(sim.cellBeams[5]!.received, 3);
  });

  it('computes UTC days and spoiler-free share text properly', () => {
    const d1 = getUtcDayNumber(new Date('2026-01-01T12:00:00Z'));
    assert.equal(d1, 1);
    const stars = calculateStars(14, 14);
    assert.equal(stars, 3);
    const msg = formatShareCommentText({
      day: 42,
      stars: 3,
      totalMoves: 14,
      totalPar: 14,
      stageMoves: [3, 5, 6],
      stagePars: [3, 5, 6],
      streak: 5,
      username: 'laser_fan',
    });
    assert.match(msg, /PRISMLINE Day #42/);
    assert.match(msg, /★★★/);
    assert.match(msg, /14\/14 moves/);
    assert.match(msg, /🟩🟩🟩/);
  });
});

describe('365-Day Deterministic Triplet Verification (1,095 Puzzles)', () => {
  it('generates and BFS-solves all 365 daily triplets with optimalMoves <= par and zero broken circuits', () => {
    const start = Date.now();
    let totalPuzzles = 0;

    for (let day = 1; day <= TOTAL_ARCHIVE_DAYS; day++) {
      const triplet = getDailyTriplet(day);
      assert.equal(triplet.day, day);
      assert.equal(triplet.stages.length, 3);

      for (const stage of triplet.stages) {
        totalPuzzles++;
        const initialSim = simulateStage(stage);
        assert.equal(
          initialSim.solved,
          false,
          `Day ${day} stage ${stage.label} should not start pre-solved`
        );

        const bfs = solveStageMinMoves(stage.size, stage.cells, 32768);
        assert.equal(
          bfs.solvable,
          true,
          `Day ${day} stage ${stage.label} must be BFS solvable`
        );
        assert.ok(
          bfs.optimalMoves >= 2 && bfs.optimalMoves <= stage.par,
          `Day ${day} stage ${stage.label} optimalMoves (${bfs.optimalMoves}) must satisfy 2 <= opt <= par (${stage.par})`
        );

        const verifiedMin = computeMinimumRotationMoves(stage.cells, bfs.solutionRotations);
        assert.equal(verifiedMin, bfs.optimalMoves);

        const solvedSim = simulateStage(stage, bfs.solutionRotations);
        assert.equal(
          solvedSim.solved,
          true,
          `Day ${day} stage ${stage.label} BFS solution must solve simulation`
        );
        assert.equal(
          solvedSim.activeRotatables,
          solvedSim.totalRotatables,
          `Day ${day} stage ${stage.label} should have zero unused rotatable tiles`
        );
      }
    }

    const elapsedMs = Date.now() - start;
    console.log(
      `Verified ${totalPuzzles} puzzles across ${TOTAL_ARCHIVE_DAYS} days in ${elapsedMs}ms`
    );
    assert.equal(totalPuzzles, 1095);
  });
});
