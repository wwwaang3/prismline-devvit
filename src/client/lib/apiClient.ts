import { clampDayNumber, getUtcDayNumber } from '../../shared/dates.ts';
import {
  calculateStars,
  computeMinimumRotationMoves,
  formatShareCommentText,
  simulateStage,
} from '../../shared/engine.ts';
import { getDailyTriplet } from '../../shared/generator.ts';
import type {
  CompleteApiResponse,
  CompleteStageSubmission,
  DailyApiResponse,
  DailyCommunityStats,
  LeaderboardEntry,
  PlayerDailyProgress,
  ShareCommentResponse,
} from '../../shared/types.ts';
import { isDevvitRuntime } from './devvitEnv.ts';

const STORAGE_KEY_PROGRESS = 'prismline_v1_progress_by_day';
const STORAGE_KEY_STREAK = 'prismline_v1_streak';

type StoredStreak = {
  streak: number;
  bestStreak: number;
  lastCompletedDay: number;
};

const readLocalProgressMap = (): Record<string, PlayerDailyProgress> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROGRESS);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PlayerDailyProgress>;
  } catch {
    return {};
  }
};

const writeLocalProgressMap = (map: Record<string, PlayerDailyProgress>): void => {
  try {
    localStorage.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
};

const readLocalStreak = (): StoredStreak => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STREAK);
    if (!raw) return { streak: 0, bestStreak: 0, lastCompletedDay: 0 };
    return JSON.parse(raw) as StoredStreak;
  } catch {
    return { streak: 0, bestStreak: 0, lastCompletedDay: 0 };
  }
};

const writeLocalStreak = (data: StoredStreak): void => {
  try {
    localStorage.setItem(STORAGE_KEY_STREAK, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
};

const buildSimulatedCommunity = (
  day: number,
  totalPar: number,
  localProgress: PlayerDailyProgress | null,
  streak: number
): DailyCommunityStats => {
  const baseCompletions = 142 + ((day * 19) % 83);
  const histogram: Record<string, number> = {
    [String(totalPar)]: 38 + (day % 14),
    [String(totalPar + 1)]: 46 + ((day * 3) % 18),
    [String(totalPar + 2)]: 31 + ((day * 5) % 12),
    [String(totalPar + 3)]: 17 + ((day * 7) % 9),
    [String(totalPar + 4)]: 10 + ((day * 2) % 6),
  };

  if (localProgress) {
    const key = String(localProgress.totalMoves);
    histogram[key] = (histogram[key] ?? 0) + 1;
  }

  let totalCount = 0;
  let weightedSum = 0;
  for (const [mStr, count] of Object.entries(histogram)) {
    totalCount += count;
    weightedSum += Number.parseInt(mStr, 10) * count;
  }

  const leaderboard: LeaderboardEntry[] = [
    { username: 'prism_weaver', totalMoves: totalPar, stars: 3, streak: 14 },
    { username: 'raytrace_snoo', totalMoves: totalPar, stars: 3, streak: 9 },
    { username: 'amber_lattice', totalMoves: totalPar + 1, stars: 3, streak: 7 },
    { username: 'cyan_refract', totalMoves: totalPar + 2, stars: 2, streak: 5 },
  ];

  if (localProgress) {
    leaderboard.push({
      username: 'you (preview)',
      totalMoves: localProgress.totalMoves,
      stars: localProgress.stars,
      streak: Math.max(1, streak),
    });
  }

  leaderboard.sort((a, b) => a.totalMoves - b.totalMoves || b.streak - a.streak);

  return {
    totalCompletions: Math.max(baseCompletions, totalCount),
    averageMoves: Math.round((weightedSum / Math.max(1, totalCount)) * 10) / 10,
    moveHistogram: histogram,
    leaderboard: leaderboard.slice(0, 8),
    isSimulated: true,
  };
};

export const fetchDailyPuzzle = async (requestedDay?: number): Promise<DailyApiResponse> => {
  if (isDevvitRuntime()) {
    const qs = requestedDay !== undefined ? `?day=${requestedDay}` : '';
    const res = await fetch(`/api/daily${qs}`);
    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }
    return (await res.json()) as DailyApiResponse;
  }

  const todayUtcDay = getUtcDayNumber();
  const day = clampDayNumber(requestedDay ?? todayUtcDay);
  const puzzle = getDailyTriplet(day);
  const totalPar =
    puzzle.stages[0].par + puzzle.stages[1].par + puzzle.stages[2].par;
  const map = readLocalProgressMap();
  const progress = map[String(day)] ?? null;
  const streakInfo = readLocalStreak();

  return {
    day,
    todayUtcDay,
    dateUtc: puzzle.dateUtc,
    username: 'preview_player',
    postId: null,
    streak: streakInfo.streak,
    bestStreak: streakInfo.bestStreak,
    puzzle,
    progress,
    community: buildSimulatedCommunity(day, totalPar, progress, streakInfo.streak),
  };
};

export const submitPuzzleCompletion = async (
  submission: CompleteStageSubmission
): Promise<CompleteApiResponse> => {
  if (isDevvitRuntime()) {
    const res = await fetch('/api/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message ?? `Server error ${res.status}`);
    }
    return (await res.json()) as CompleteApiResponse;
  }

  const day = clampDayNumber(submission.day);
  const triplet = getDailyTriplet(day);
  const verifiedMoves: [number, number, number] = [0, 0, 0];

  for (let s = 0; s < 3; s++) {
    const stage = triplet.stages[s]!;
    const rots = submission.stageRotations[s]!;
    const minReq = computeMinimumRotationMoves(stage.cells, rots);
    if (minReq === null) {
      throw new Error(`Invalid rotation vector for stage ${stage.label}`);
    }
    if (!simulateStage(stage, rots).solved) {
      throw new Error(`Stage ${stage.label} is not solved yet`);
    }
    verifiedMoves[s] = Math.max(submission.stageMoves[s]!, minReq);
  }

  const stagePars: [number, number, number] = [
    triplet.stages[0].par,
    triplet.stages[1].par,
    triplet.stages[2].par,
  ];
  const totalPar = stagePars[0] + stagePars[1] + stagePars[2];
  const totalMoves = verifiedMoves[0] + verifiedMoves[1] + verifiedMoves[2];
  const stars = calculateStars(totalMoves, totalPar);

  const map = readLocalProgressMap();
  const prev = map[String(day)] ?? null;
  let streakInfo = readLocalStreak();

  if (!prev) {
    const nextStreak =
      streakInfo.lastCompletedDay === day - 1 ||
      (day === 1 && streakInfo.lastCompletedDay === 365)
        ? streakInfo.streak + 1
        : streakInfo.lastCompletedDay === day
          ? Math.max(1, streakInfo.streak)
          : 1;
    streakInfo = {
      streak: nextStreak,
      bestStreak: Math.max(streakInfo.bestStreak, nextStreak),
      lastCompletedDay: day,
    };
    writeLocalStreak(streakInfo);
  }

  const shareText = formatShareCommentText({
    day,
    stars,
    totalMoves,
    totalPar,
    stageMoves: verifiedMoves,
    stagePars,
    streak: streakInfo.streak,
  });

  const bestMoves = prev ? Math.min(prev.totalMoves, totalMoves) : totalMoves;
  const bestStars = prev ? (Math.max(prev.stars, stars) as 1 | 2 | 3) : stars;
  const progress: PlayerDailyProgress = {
    completed: true,
    totalMoves: bestMoves,
    stageMoves: prev && prev.totalMoves <= totalMoves ? prev.stageMoves : verifiedMoves,
    stars: bestStars,
    sharedToReddit: prev?.sharedToReddit ?? false,
    shareGrid: shareText,
  };
  map[String(day)] = progress;
  writeLocalProgressMap(map);

  return {
    ok: true,
    day,
    totalMoves: bestMoves,
    totalPar,
    stars: bestStars,
    streak: streakInfo.streak,
    bestStreak: streakInfo.bestStreak,
    shareText,
    progress,
    community: buildSimulatedCommunity(day, totalPar, progress, streakInfo.streak),
  };
};

export const shareDailyResult = async (day: number): Promise<ShareCommentResponse> => {
  if (isDevvitRuntime()) {
    const res = await fetch('/api/share-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message ?? `Failed to post comment (${res.status})`);
    }
    return (await res.json()) as ShareCommentResponse;
  }

  const map = readLocalProgressMap();
  const progress = map[String(day)];
  if (!progress) {
    throw new Error('Complete all 3 stages first');
  }
  const alreadyShared = progress.sharedToReddit;
  progress.sharedToReddit = true;
  map[String(day)] = progress;
  writeLocalProgressMap(map);

  return {
    ok: true,
    alreadyShared,
    commentUrl: null,
    shareText: progress.shareGrid,
  };
};
