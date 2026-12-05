import { useState } from 'react';
import type {
  DailyCommunityStats,
  PlayerDailyProgress,
} from '../../shared/types.ts';

type VictoryModalProps = {
  day: number;
  title: string;
  totalPar: number;
  stagePars: readonly [number, number, number];
  progress: PlayerDailyProgress;
  streak: number;
  bestStreak: number;
  community: DailyCommunityStats;
  isDevvit: boolean;
  onShareToReddit: () => Promise<{ alreadyShared: boolean; commentUrl: string | null }>;
  onCopyText: (text: string) => void;
  onClose: () => void;
  onOpenArchive: () => void;
};

export const VictoryModal = ({
  day,
  title,
  totalPar,
  stagePars,
  progress,
  streak,
  bestStreak,
  community,
  isDevvit,
  onShareToReddit,
  onCopyText,
  onClose,
  onOpenArchive,
}: VictoryModalProps) => {
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(
    progress.sharedToReddit ? 'Already shared to Reddit comments for this day.' : null
  );

  const histEntries = Object.entries(community.moveHistogram)
    .map(([m, count]) => ({ moves: Number.parseInt(m, 10), count }))
    .filter((x) => Number.isFinite(x.moves) && x.count > 0)
    .sort((a, b) => a.moves - b.moves)
    .slice(0, 7);

  const maxHistCount = Math.max(1, ...histEntries.map((e) => e.count));

  const handleShareClick = async () => {
    setSharing(true);
    try {
      const res = await onShareToReddit();
      if (res.alreadyShared) {
        setShareNote('Already posted your result to this thread today!');
      } else if (isDevvit) {
        setShareNote('Posted spoiler-free result to Reddit comments!');
      } else {
        setShareNote('Preview mode: spoiler-free comment ready (live Reddit posts inside Devvit).');
      }
    } catch (err) {
      setShareNote(err instanceof Error ? err.message : 'Unable to share comment');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Victory Summary"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0c1224] border border-cyan-400/30 shadow-[0_0_60px_-10px_rgba(34,211,238,0.35)] p-5 md:p-6 text-slate-100">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-cyan-400">
              <span>Day #{day} Cleared</span>
              <span>·</span>
              <span>{title}</span>
            </div>
            <h2 className="text-2xl font-bold text-white mt-1 flex items-center gap-3">
              <span>{'★'.repeat(progress.stars) + '☆'.repeat(3 - progress.stars)}</span>
              <span className="text-base font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 rounded-full">
                {progress.totalMoves} / {totalPar} moves
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-sm cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Stage breakdown + Streak */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 my-4">
          {(['Warmup', 'Core', 'Master'] as const).map((label, idx) => (
            <div
              key={label}
              className="rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2.5"
            >
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                {label}
              </div>
              <div className="text-lg font-bold text-white mt-0.5">
                {progress.stageMoves[idx]}{' '}
                <span className="text-xs font-normal text-slate-400">
                  / {stagePars[idx]} par
                </span>
              </div>
            </div>
          ))}
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-amber-300">
              Streak
            </div>
            <div className="text-lg font-bold text-amber-200 mt-0.5">
              🔥 {streak}d
            </div>
          </div>
          <div className="rounded-xl bg-fuchsia-500/10 border border-fuchsia-400/30 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-fuchsia-300">
              Best
            </div>
            <div className="text-lg font-bold text-fuchsia-200 mt-0.5">
              ★ {bestStreak}d
            </div>
          </div>
        </div>

        {/* Spoiler-free share card & actions */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 mb-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Spoiler-Free Share Card
            </span>
            <span className="text-[11px] text-cyan-300">
              Reddit Markdown · Zero spoilers
            </span>
          </div>
          <pre className="text-xs text-slate-200 whitespace-pre-wrap font-mono bg-slate-900/80 rounded-lg p-2.5 border border-slate-800">
            {progress.shareGrid}
          </pre>
          <div className="flex flex-wrap items-center gap-2.5 mt-3">
            <button
              type="button"
              disabled={sharing}
              onClick={() => {
                void handleShareClick();
              }}
              className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-sm cursor-pointer disabled:opacity-60 transition"
            >
              {sharing
                ? 'Posting to Thread...'
                : progress.sharedToReddit
                  ? 'Shared to Reddit Comments ✓'
                  : 'Share Result to Comments'}
            </button>
            <button
              type="button"
              onClick={() => onCopyText(progress.shareGrid)}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer"
            >
              Copy Grid
            </button>
            <button
              type="button"
              onClick={onOpenArchive}
              className="px-4 py-2.5 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-cyan-300 font-semibold text-sm cursor-pointer"
            >
              Play Archive
            </button>
          </div>
          {shareNote && (
            <p className="text-xs text-cyan-300 mt-2">{shareNote}</p>
          )}
        </div>

        {/* Community Histogram + Leaderboard */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 whitespace-nowrap">
                Community Moves
              </span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                {community.isSimulated ? 'Simulated Preview' : `${community.totalCompletions} solves`}
              </span>
            </div>
            <div className="space-y-2">
              {histEntries.map((entry) => {
                const isYou = entry.moves === progress.totalMoves;
                const pct = Math.max(10, Math.round((entry.count / maxHistCount) * 100));
                return (
                  <div key={entry.moves} className="flex items-center gap-2 text-xs">
                    <span className="w-10 text-right font-mono text-slate-400">
                      {entry.moves}m
                    </span>
                    <div className="flex-1 h-5 bg-slate-950 rounded-md overflow-hidden border border-slate-800/80">
                      <div
                        className={`h-full flex items-center px-2 font-semibold ${
                          isYou
                            ? 'bg-gradient-to-r from-cyan-500 to-emerald-400 text-slate-950'
                            : 'bg-slate-700/80 text-slate-200'
                        }`}
                        style={{ width: `${pct}%` }}
                      >
                        {entry.count}
                      </div>
                    </div>
                    {isYou && (
                      <span className="text-[10px] font-bold text-cyan-300">YOU</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Daily Leaderboard
              </span>
              <span className="text-[11px] text-slate-400">
                Avg {community.averageMoves || progress.totalMoves} moves
              </span>
            </div>
            <div className="space-y-1.5">
              {community.leaderboard.slice(0, 5).map((row, idx) => (
                <div
                  key={`${row.username}-${idx}`}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800/70"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-mono text-slate-400 w-4">#{idx + 1}</span>
                    <span className="font-medium text-slate-200 truncate">
                      {row.username}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-amber-300">{'★'.repeat(row.stars)}</span>
                    <span className="font-mono font-semibold text-cyan-300">
                      {row.totalMoves}m
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
