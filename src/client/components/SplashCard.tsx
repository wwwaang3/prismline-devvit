import type { MouseEvent } from 'react';
import type { DailyApiResponse } from '../../shared/types.ts';

type SplashCardProps = {
  daily: DailyApiResponse | null;
  username: string;
  onPlay: (event: MouseEvent<HTMLButtonElement>) => void;
};

export const SplashCard = ({ daily, username, onPlay }: SplashCardProps) => {
  const day = daily?.day ?? 1;
  const title = daily?.puzzle.title ?? 'Refraction Gate';
  const totalPar = daily
    ? daily.puzzle.stages[0].par +
      daily.puzzle.stages[1].par +
      daily.puzzle.stages[2].par
    : 15;
  const streak = daily?.streak ?? 0;
  const completions = daily?.community.totalCompletions ?? 0;

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-5 bg-[radial-gradient(circle_at_top,#172554_0%,#070913_68%)] text-slate-100 relative overflow-hidden">
      {/* Decorative laser accent rays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[540px] h-[220px] rounded-full bg-cyan-500/10 blur-3xl"
      />
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#0b1122]/90 border border-cyan-400/25 p-6 shadow-[0_0_60px_-15px_rgba(34,211,238,0.35)] text-center">
        <div className="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300 mb-3">
          <span className="inline-block w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          <span>Reddit Daily Optical Puzzle</span>
        </div>

        <img
          src="./prismline-emblem.svg"
          alt="PRISMLINE Prism Emblem"
          className="w-24 h-24 mx-auto mb-3 drop-shadow-[0_0_24px_rgba(34,211,238,0.45)]"
        />

        <h1 className="text-3xl font-black tracking-[0.14em] text-white">
          PRISMLINE
        </h1>
        <p className="text-sm font-medium text-cyan-300 mt-1">
          Day #{day} · {title}
        </p>
        <p className="text-xs text-slate-400 mt-2 max-w-xs mx-auto leading-relaxed">
          Rotate mirrors, splitters &amp; prism combiners to route Cyan, Amber &amp;
          Magenta beams into crystal targets.
        </p>

        {/* Quick Telemetry Chips */}
        <div className="grid grid-cols-3 gap-2 my-4">
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 py-2 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Ladder
            </div>
            <div className="text-sm font-bold text-white">3 Stages</div>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 py-2 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Total Par
            </div>
            <div className="text-sm font-bold text-emerald-300">{totalPar} moves</div>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 py-2 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Streak
            </div>
            <div className="text-sm font-bold text-amber-300">
              {streak > 0 ? `🔥 ${streak}d` : `${completions} played`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onPlay}
          className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-extrabold text-base tracking-wide shadow-[0_0_28px_-4px_rgba(34,211,238,0.65)] cursor-pointer transition active:scale-[0.98]"
        >
          {daily?.progress?.completed
            ? `View Result (${daily.progress.totalMoves}/${totalPar}) · Replay`
            : 'Play Today’s PRISMLINE'}
        </button>

        <div className="mt-3 flex items-center justify-center gap-3 text-[11px] text-slate-400">
          <span>{username !== 'anonymous' ? `u/${username}` : 'Guest Optician'}</span>
          <span>·</span>
          <span>Warmup 5×5 → Core 6×6 → Master 6×6</span>
        </div>
      </div>
    </div>
  );
};
