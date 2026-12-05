import { useState } from 'react';
import {
  TOTAL_ARCHIVE_DAYS,
  clampDayNumber,
  formatUtcDateForDay,
} from '../../shared/dates.ts';

type ArchiveModalProps = {
  currentDay: number;
  todayUtcDay: number;
  onSelectDay: (day: number) => void;
  onClose: () => void;
};

const FEATURED_DAYS = [1, 7, 21, 42, 88, 128, 200, 256, 300, 365];

export const ArchiveModal = ({
  currentDay,
  todayUtcDay,
  onSelectDay,
  onClose,
}: ArchiveModalProps) => {
  const [customInput, setCustomInput] = useState(String(currentDay));

  const handleJump = (day: number) => {
    onSelectDay(clampDayNumber(day));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Puzzle Archive"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0c1224] border border-cyan-400/30 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Daily Puzzle Archive</h2>
            <p className="text-xs text-slate-400">
              Sample any of {TOTAL_ARCHIVE_DAYS} deterministic daily optical triplets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
          >
            Close
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = Number.parseInt(customInput, 10);
            if (Number.isFinite(parsed)) {
              handleJump(parsed);
            }
          }}
          className="flex items-center gap-2 mb-4"
        >
          <input
            type="number"
            min={1}
            max={TOTAL_ARCHIVE_DAYS}
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            aria-label="Jump to Day Number"
            className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Load Day
          </button>
          <button
            type="button"
            onClick={() => handleJump(todayUtcDay)}
            className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 hover:bg-emerald-500/30 text-emerald-200 font-semibold text-xs cursor-pointer"
          >
            Today (#{todayUtcDay})
          </button>
        </form>

        <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
          Quick Sample Days
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {FEATURED_DAYS.map((d) => {
            const active = d === currentDay;
            return (
              <button
                key={d}
                type="button"
                onClick={() => handleJump(d)}
                className={`rounded-xl p-2.5 text-left border cursor-pointer transition ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                    : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 text-slate-300'
                }`}
              >
                <div className="font-bold text-sm">Day #{d}</div>
                <div className="text-[10px] text-slate-400">
                  {formatUtcDateForDay(d)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
