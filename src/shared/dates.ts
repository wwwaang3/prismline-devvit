const EPOCH_UTC_MS = Date.UTC(2026, 0, 1); // Day #1 = 2026-01-01 UTC
const MS_PER_DAY = 86_400_000;
export const TOTAL_ARCHIVE_DAYS = 365;

/**
 * Maps a UTC date (defaults to now) to a 1-indexed daily puzzle number in [1, 365].
 */
export const getUtcDayNumber = (date: Date = new Date()): number => {
  const utcMidnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  const diffDays = Math.floor((utcMidnight - EPOCH_UTC_MS) / MS_PER_DAY);
  const wrapped = ((diffDays % TOTAL_ARCHIVE_DAYS) + TOTAL_ARCHIVE_DAYS) % TOTAL_ARCHIVE_DAYS;
  return wrapped + 1;
};

/**
 * Formats YYYY-MM-DD in UTC for a 1-indexed day within the 2026 calendar cycle.
 */
export const formatUtcDateForDay = (day: number): string => {
  const clamped = Math.max(1, Math.min(TOTAL_ARCHIVE_DAYS, Math.floor(day)));
  const d = new Date(EPOCH_UTC_MS + (clamped - 1) * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dayOfMonth}`;
};

export const clampDayNumber = (day: number): number => {
  if (!Number.isFinite(day)) return 1;
  return Math.max(1, Math.min(TOTAL_ARCHIVE_DAYS, Math.floor(day)));
};
