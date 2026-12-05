import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  COLOR_HEX,
  COLOR_NAME,
  COLOR_SHORT,
  applyRotations,
  getInitialRotations,
  getRotatableIndices,
  getTileStateCount,
  simulateCells,
} from '../shared/engine.ts';
import type {
  DailyApiResponse,
  SimulationResult,
  StagePuzzle,
} from '../shared/types.ts';
import { ArchiveModal } from './components/ArchiveModal.tsx';
import { PrismBoard } from './components/PrismBoard.tsx';
import { SplashCard } from './components/SplashCard.tsx';
import { VictoryModal } from './components/VictoryModal.tsx';
import {
  fetchDailyPuzzle,
  shareDailyResult,
  submitPuzzleCompletion,
} from './lib/apiClient.ts';
import { isDevvitRuntime, safeShowToast } from './lib/devvitEnv.ts';
import { soundEngine } from './lib/sound.ts';

type HistoryEntry = {
  rotations: number[];
  moves: number;
};

type StageState = {
  rotations: number[];
  moves: number;
  solved: boolean;
  history: HistoryEntry[];
};

const createInitialStageStates = (stages: readonly StagePuzzle[]): StageState[] =>
  stages.map((st) => ({
    rotations: getInitialRotations(st.cells),
    moves: 0,
    solved: false,
    history: [],
  }));

const getCrystalTargets = (
  stage: StagePuzzle,
  sim: SimulationResult
): Array<{ idx: number; target: number; received: number; matched: boolean }> => {
  const list: Array<{ idx: number; target: number; received: number; matched: boolean }> =
    [];
  for (let i = 0; i < stage.cells.length; i++) {
    const cell = stage.cells[i];
    if (cell && cell.kind === 'receiver') {
      const received = sim.cellBeams[i]?.received ?? 0;
      list.push({
        idx: i,
        target: cell.target,
        received,
        matched: received === cell.target,
      });
    }
  }
  return list;
};

export const App = () => {
  const inDevvit = isDevvitRuntime();
  const [daily, setDaily] = useState<DailyApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeStageIdx, setActiveStageIdx] = useState<0 | 1 | 2>(0);
  const [stageStates, setStageStates] = useState<StageState[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [lastRotatedIdx, setLastRotatedIdx] = useState<number | null>(null);

  const [showOnboarding, setShowOnboarding] = useState(true);
  const [showArchive, setShowArchive] = useState(false);
  const [showVictory, setShowVictory] = useState(false);
  const [showSplashPreview, setShowSplashPreview] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('splash') === '1'
      : false
  );
  const [muted, setMuted] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [submittingDaily, setSubmittingDaily] = useState(false);

  const submittedDayRef = useRef<number | null>(null);

  const notify = useCallback((text: string, appearance: 'neutral' | 'success' = 'neutral') => {
    safeShowToast(text, appearance, (msg) => {
      setToastMsg(msg);
    });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const loadDay = useCallback(async (requestedDay?: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDailyPuzzle(requestedDay);
      setDaily(data);
      setStageStates(createInitialStageStates(data.puzzle.stages));
      setActiveStageIdx(0);
      setSelectedIdx(null);
      setLastRotatedIdx(null);
      setShowVictory(false);
      submittedDayRef.current = null;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load daily puzzle');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const dayParam = params.get('day');
    const parsedDay = dayParam ? Number.parseInt(dayParam, 10) : undefined;
    void fetchDailyPuzzle(Number.isFinite(parsedDay) ? parsedDay : undefined)
      .then((data) => {
        if (!active) return;
        setDaily(data);
        setStageStates(createInitialStageStates(data.puzzle.stages));
        setActiveStageIdx(0);
        setSelectedIdx(null);
        setLastRotatedIdx(null);
        setShowVictory(false);
        submittedDayRef.current = null;
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load daily puzzle'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentStage = daily?.puzzle.stages[activeStageIdx] ?? null;
  const currentStageState = stageStates[activeStageIdx] ?? null;

  const currentRotIndices = useMemo(
    () => (currentStage ? getRotatableIndices(currentStage.cells) : []),
    [currentStage]
  );

  const currentCells = useMemo(() => {
    if (!currentStage || !currentStageState) return [];
    return applyRotations(
      currentStage.cells,
      currentRotIndices,
      currentStageState.rotations
    );
  }, [currentStage, currentRotIndices, currentStageState]);

  const currentSim = useMemo(() => {
    if (!currentStage || currentCells.length === 0) return null;
    return simulateCells(currentStage.size, currentCells);
  }, [currentStage, currentCells]);

  const allStagesSolved =
    stageStates.length === 3 && stageStates.every((st) => st.solved);

  // Submit completion when all 3 stages are solved
  useEffect(() => {
    if (!daily || !allStagesSolved || submittingDaily) return;
    if (submittedDayRef.current === daily.day) return;

    submittedDayRef.current = daily.day;
    setSubmittingDaily(true);

    const payload = {
      day: daily.day,
      stageRotations: [
        stageStates[0]!.rotations,
        stageStates[1]!.rotations,
        stageStates[2]!.rotations,
      ] as [number[], number[], number[]],
      stageMoves: [
        stageStates[0]!.moves,
        stageStates[1]!.moves,
        stageStates[2]!.moves,
      ] as [number, number, number],
    };

    void submitPuzzleCompletion(payload)
      .then((res) => {
        setDaily((prev) =>
          prev
            ? {
                ...prev,
                streak: res.streak,
                bestStreak: res.bestStreak,
                progress: res.progress,
                community: res.community,
              }
            : prev
        );
        soundEngine.playDailyVictory();
        setShowVictory(true);
      })
      .catch((err) => {
        submittedDayRef.current = null;
        notify(err instanceof Error ? err.message : 'Failed to verify score');
      })
      .finally(() => {
        setSubmittingDaily(false);
      });
  }, [allStagesSolved, daily, notify, stageStates, submittingDaily]);

  const handleRotateCell = useCallback(
    (cellIdx: number) => {
      if (!currentStage || !currentStageState || currentStageState.solved) return;
      const rotPos = currentRotIndices.indexOf(cellIdx);
      if (rotPos === -1) return;

      const tile = currentStage.cells[cellIdx];
      if (!tile) return;
      const states = getTileStateCount(tile);
      if (states === 0) return;

      setShowOnboarding(false);
      setSelectedIdx(cellIdx);
      setLastRotatedIdx(cellIdx);

      const prevRots = currentStageState.rotations;
      const nextRots = prevRots.slice();
      const prevVal = nextRots[rotPos] ?? 0;
      nextRots[rotPos] = (prevVal + 1) % states;
      const nextMoves = currentStageState.moves + 1;

      const patched = applyRotations(currentStage.cells, currentRotIndices, nextRots);
      const nextSim = simulateCells(currentStage.size, patched);
      const prevSolvedCount = currentSim?.solvedReceivers ?? 0;

      if (nextSim.solved) {
        soundEngine.playStageClear();
      } else if (nextSim.solvedReceivers > prevSolvedCount) {
        soundEngine.playCrystalLock(nextSim.solvedReceivers);
      } else {
        soundEngine.playRotate();
      }

      setStageStates((prev) =>
        prev.map((st, idx) =>
          idx === activeStageIdx
            ? {
                rotations: nextRots,
                moves: nextMoves,
                solved: nextSim.solved,
                history: [
                  ...st.history,
                  { rotations: prevRots, moves: st.moves },
                ],
              }
            : st
        )
      );
    },
    [activeStageIdx, currentRotIndices, currentSim, currentStage, currentStageState]
  );

  const handleUndo = useCallback(() => {
    if (!currentStageState || currentStageState.history.length === 0) return;
    if (currentStageState.solved) return;

    const last = currentStageState.history[currentStageState.history.length - 1]!;
    soundEngine.playRotate();
    setStageStates((prev) =>
      prev.map((st, idx) =>
        idx === activeStageIdx
          ? {
              rotations: last.rotations,
              moves: last.moves,
              solved: false,
              history: st.history.slice(0, -1),
            }
          : st
      )
    );
  }, [activeStageIdx, currentStageState]);

  const handleResetStage = useCallback(() => {
    if (!currentStage) return;
    soundEngine.playRotate();
    setStageStates((prev) =>
      prev.map((st, idx) =>
        idx === activeStageIdx
          ? {
              rotations: getInitialRotations(currentStage.cells),
              moves: 0,
              solved: false,
              history: [],
            }
          : st
      )
    );
  }, [activeStageIdx, currentStage]);

  // Keyboard support: Arrows/WASD move cursor, Space/Enter rotate, U undo, R reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (showArchive || showVictory || showSplashPreview || !currentStage) return;

      const size = currentStage.size;
      const cur = selectedIdx ?? currentRotIndices[0] ?? 0;
      const r = Math.floor(cur / size);
      const c = cur % size;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setSelectedIdx(((r - 1 + size) % size) * size + c);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setSelectedIdx(((r + 1) % size) * size + c);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setSelectedIdx(r * size + ((c - 1 + size) % size));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setSelectedIdx(r * size + ((c + 1) % size));
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        if (selectedIdx !== null) {
          handleRotateCell(selectedIdx);
        }
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleResetStage();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentRotIndices,
    currentStage,
    handleResetStage,
    handleRotateCell,
    handleUndo,
    selectedIdx,
    showArchive,
    showSplashPreview,
    showVictory,
  ]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied spoiler-free score grid to clipboard!', 'success');
    } catch {
      notify('Copy failed — select and copy text from card');
    }
  };

  if (showSplashPreview && daily) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowSplashPreview(false)}
          className="fixed top-4 right-4 z-50 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-cyan-400/40 text-cyan-300 text-xs font-semibold cursor-pointer hover:bg-slate-800"
        >
          ← Back to Game Board
        </button>
        <SplashCard
          daily={daily}
          username={daily.username}
          onPlay={() => setShowSplashPreview(false)}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#070913] text-slate-300 gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
        <div className="text-sm font-medium tracking-wide">
          Calibrating optical prisms...
        </div>
      </div>
    );
  }

  if (errorMsg || !daily || !currentStage || !currentStageState || !currentSim) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#070913] text-slate-200 p-6 text-center gap-3">
        <p className="text-rose-400 font-semibold">{errorMsg ?? 'Puzzle unavailable'}</p>
        <button
          type="button"
          onClick={() => void loadDay()}
          className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const stagePars: [number, number, number] = [
    daily.puzzle.stages[0].par,
    daily.puzzle.stages[1].par,
    daily.puzzle.stages[2].par,
  ];
  const totalPar = stagePars[0] + stagePars[1] + stagePars[2];
  const totalLiveMoves = stageStates.reduce((acc, s) => acc + s.moves, 0);
  const crystals = getCrystalTargets(currentStage, currentSim);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,#121c3a_0%,#070913_65%)] text-slate-100">
      {/* Toast banner for standalone preview */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-cyan-400/50 text-cyan-200 text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3 sm:px-5 py-3 flex flex-col gap-3">
        {/* Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#0b1122]/85 border border-slate-800/90 px-4 py-2.5 backdrop-blur">
          <div className="flex items-center gap-3">
            <img
              src="./prismline-emblem.svg"
              alt="PRISMLINE"
              className="w-8 h-8 rounded-lg"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black tracking-[0.12em] text-white">
                  PRISMLINE
                </h1>
                <button
                  type="button"
                  onClick={() => setShowArchive(true)}
                  className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 hover:bg-cyan-500/25 text-cyan-300 text-xs font-semibold cursor-pointer transition"
                >
                  Day #{daily.day} ▾
                </button>
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-2">
                <span className="font-medium text-slate-300">{daily.puzzle.title}</span>
                <span>·</span>
                <span>{daily.dateUtc} UTC</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs font-bold">
              🔥 {daily.streak}d Streak
            </span>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              {muted ? '🔇 Muted' : '🔊 Sound'}
            </button>
            {!inDevvit && (
              <button
                type="button"
                onClick={() => setShowSplashPreview(true)}
                className="hidden sm:inline-flex px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs font-semibold text-cyan-300 cursor-pointer"
              >
                Reddit Card
              </button>
            )}
            <span
              className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${
                inDevvit
                  ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                  : 'bg-indigo-500/10 border-indigo-400/30 text-indigo-200'
              }`}
            >
              {inDevvit ? `u/${daily.username}` : 'Web Preview'}
            </span>
          </div>
        </header>

        {/* Micro-tutorial onboarding (<3s) */}
        {showOnboarding && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cyan-500/10 border border-cyan-400/30 px-3.5 py-2 text-xs text-cyan-100">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <span className="font-bold text-cyan-300">Quick Guide:</span>
              <span>1. Tap highlighted tiles to rotate</span>
              <span className="text-slate-500">→</span>
              <span>2. Route laser beams around walls</span>
              <span className="text-slate-500">→</span>
              <span>3. Match crystal colors</span>
            </div>
            <button
              type="button"
              onClick={() => setShowOnboarding(false)}
              className="px-2.5 py-0.5 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-200 font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        )}

        {/* Main 2-column Optical Bench Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start">
          {/* Left: Stage Ladder + Optical SVG Board + Action Bar */}
          <div className="flex flex-col gap-3">
            {/* 3-Stage Ladder + Move Counter */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0b1122]/80 border border-slate-800 px-3 py-2">
              <div className="flex items-center gap-1.5">
                {daily.puzzle.stages.map((st, idx) => {
                  const stState = stageStates[idx];
                  const active = idx === activeStageIdx;
                  const solved = stState?.solved ?? false;
                  return (
                    <button
                      key={st.label}
                      type="button"
                      onClick={() => {
                        setActiveStageIdx(idx as 0 | 1 | 2);
                        setSelectedIdx(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]'
                          : solved
                            ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                            : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span>{idx + 1}. {st.label}</span>
                      <span className="text-[10px] opacity-80">
                        {st.size}×{st.size}
                      </span>
                      {solved && <span>✓</span>}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono">
                  Stage:{' '}
                  <strong
                    className={
                      currentStageState.moves <= currentStage.par
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }
                  >
                    {currentStageState.moves}
                  </strong>
                  <span className="text-slate-400"> / {currentStage.par} par</span>
                </span>
                <span className="hidden sm:inline px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono text-slate-300">
                  Total: {totalLiveMoves}/{totalPar}
                </span>
              </div>
            </div>

            {/* Interactive SVG Board */}
            <PrismBoard
              stage={currentStage}
              cells={currentCells}
              simulation={currentSim}
              selectedIdx={selectedIdx}
              lastRotatedIdx={lastRotatedIdx}
              onSelectCell={(idx) => setSelectedIdx(idx)}
              onRotateCell={handleRotateCell}
            />

            {/* Controls & Stage Clear CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2 max-w-[460px] w-full mx-auto">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentStageState.history.length === 0 || currentStageState.solved}
                  onClick={handleUndo}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 disabled:opacity-40 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  ↺ Undo (U)
                </button>
                <button
                  type="button"
                  disabled={currentStageState.moves === 0}
                  onClick={handleResetStage}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 disabled:opacity-40 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  ⟲ Reset (R)
                </button>
              </div>

              {currentStageState.solved ? (
                activeStageIdx < 2 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStageIdx((activeStageIdx + 1) as 0 | 1 | 2);
                      setSelectedIdx(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-extrabold text-xs shadow-[0_0_24px_-4px_rgba(52,211,153,0.7)] cursor-pointer"
                  >
                    Stage Cleared! Next: {daily.puzzle.stages[activeStageIdx + 1]!.label} →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowVictory(true)}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 font-extrabold text-xs shadow-[0_0_24px_-4px_rgba(251,191,36,0.7)] cursor-pointer"
                  >
                    View Victory &amp; Share ★
                  </button>
                )
              ) : (
                <span className="text-[11px] text-slate-400">
                  Arrows/WASD + Space · {currentSim.solvedReceivers}/{currentSim.totalReceivers} crystals locked
                </span>
              )}
            </div>
          </div>

          {/* Right: Optical Legend, Crystal Status & Community Telemetry */}
          <aside className="flex flex-col gap-3">
            {/* Crystal Resonance Checklist */}
            <div className="rounded-2xl bg-[#0b1122]/85 border border-slate-800 p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Stage Crystal Targets
                </h2>
                <span className="text-xs font-mono text-cyan-300">
                  {currentSim.solvedReceivers}/{currentSim.totalReceivers}
                </span>
              </div>
              <div className="space-y-2">
                {crystals.map((cr, idx) => {
                  const hex = COLOR_HEX[cr.target] ?? '#f8fafc';
                  const name = COLOR_NAME[cr.target] ?? 'Prism';
                  const recipe = COLOR_SHORT[cr.target] ?? '';
                  const wrong = cr.received > 0 && !cr.matched;
                  return (
                    <div
                      key={cr.idx}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                        cr.matched
                          ? 'bg-emerald-500/10 border-emerald-400/40'
                          : wrong
                            ? 'bg-rose-500/10 border-rose-400/40'
                            : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                          style={{ backgroundColor: hex, boxShadow: `0 0 10px ${hex}` }}
                        />
                        <div>
                          <span className="font-semibold text-white">
                            Crystal {idx + 1}: {name}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">
                            ({recipe})
                          </span>
                        </div>
                      </div>
                      <span
                        className={`font-semibold ${
                          cr.matched
                            ? 'text-emerald-300'
                            : wrong
                              ? 'text-rose-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {cr.matched ? 'Locked ✓' : wrong ? 'Wrong Mix' : 'Waiting'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Additive Color Mixing + Hardware Guide */}
            <div className="rounded-2xl bg-[#0b1122]/85 border border-slate-800 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
                Optical Rules &amp; Color Mixing
              </h2>
              <div className="grid grid-cols-2 gap-2 text-[11px] mb-3">
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                  <div className="font-bold text-cyan-300">╱ ╲ Mirror (2-way)</div>
                  <div className="text-slate-400">Reflects beam 90°</div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                  <div className="font-bold text-violet-300">✛ Splitter (2-way)</div>
                  <div className="text-slate-400">Passes + reflects 90°</div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                  <div className="font-bold text-sky-300">└ Prism Bend (4-way)</div>
                  <div className="text-slate-400">Open corner only</div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2">
                  <div className="font-bold text-emerald-300">▷ Combiner (4-way)</div>
                  <div className="text-slate-400">Merges 3 faces → tip</div>
                </div>
              </div>

              <div className="space-y-1.5 text-[11px] text-slate-300 border-t border-slate-800 pt-2.5">
                <div className="flex items-center justify-between">
                  <span>
                    <span className="text-cyan-400 font-semibold">Cyan</span> +{' '}
                    <span className="text-amber-400 font-semibold">Amber</span>
                  </span>
                  <span className="text-emerald-300 font-bold">→ Emerald</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    <span className="text-cyan-400 font-semibold">Cyan</span> +{' '}
                    <span className="text-pink-400 font-semibold">Magenta</span>
                  </span>
                  <span className="text-violet-300 font-bold">→ Violet</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    <span className="text-amber-400 font-semibold">Amber</span> +{' '}
                    <span className="text-pink-400 font-semibold">Magenta</span>
                  </span>
                  <span className="text-rose-300 font-bold">→ Coral</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    <span className="text-cyan-400">C</span> +{' '}
                    <span className="text-amber-400">A</span> +{' '}
                    <span className="text-pink-400">M</span>
                  </span>
                  <span className="text-white font-bold">→ Prism White</span>
                </div>
              </div>
            </div>

            {/* Community Telemetry Card */}
            <div className="rounded-2xl bg-[#0b1122]/85 border border-slate-800 p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Daily Community
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                  {daily.community.isSimulated ? 'Simulated Preview' : 'Reddit Live'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2.5">
                <span>{daily.community.totalCompletions} completions</span>
                <span>Avg {daily.community.averageMoves || totalPar} moves</span>
              </div>
              <div className="space-y-1">
                {daily.community.leaderboard.slice(0, 3).map((row, idx) => (
                  <div
                    key={`${row.username}-${idx}`}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800/70"
                  >
                    <span className="text-slate-300 truncate">
                      #{idx + 1} {row.username}
                    </span>
                    <span className="font-mono text-cyan-300 font-semibold">
                      {row.totalMoves}m {'★'.repeat(row.stars)}
                    </span>
                  </div>
                ))}
                {daily.community.leaderboard.length === 0 && (
                  <div className="text-xs text-slate-500 py-1">
                    Be the first to set today’s benchmark!
                  </div>
                )}
              </div>
              {daily.progress?.completed && (
                <button
                  type="button"
                  onClick={() => setShowVictory(true)}
                  className="mt-3 w-full py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 hover:bg-cyan-500/25 text-cyan-200 text-xs font-bold cursor-pointer"
                >
                  Open Results &amp; Share Card
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>

      {showArchive && (
        <ArchiveModal
          currentDay={daily.day}
          todayUtcDay={daily.todayUtcDay}
          onSelectDay={(d) => {
            void loadDay(d);
          }}
          onClose={() => setShowArchive(false)}
        />
      )}

      {showVictory && daily.progress && (
        <VictoryModal
          day={daily.day}
          title={daily.puzzle.title}
          totalPar={totalPar}
          stagePars={stagePars}
          progress={daily.progress}
          streak={daily.streak}
          bestStreak={daily.bestStreak}
          community={daily.community}
          isDevvit={inDevvit}
          onShareToReddit={async () => {
            const res = await shareDailyResult(daily.day);
            setDaily((prev) =>
              prev && prev.progress
                ? {
                    ...prev,
                    progress: { ...prev.progress, sharedToReddit: true },
                  }
                : prev
            );
            return {
              alreadyShared: res.alreadyShared,
              commentUrl: res.commentUrl,
            };
          }}
          onCopyText={(txt) => {
            void handleCopyText(txt);
          }}
          onClose={() => setShowVictory(false)}
          onOpenArchive={() => {
            setShowVictory(false);
            setShowArchive(true);
          }}
        />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
