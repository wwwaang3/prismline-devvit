import type { T1, T3 } from '@devvit/shared-types/tid.js';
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

export type RedisStore = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string | void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hMGet(key: string, fields: string[]): Promise<(string | null)[]>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: Array<{ member: string; score: number }>): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean }
  ): Promise<Array<{ member: string; score: number }>>;
};

export type RedditService = {
  submitComment(opts: {
    id: T1 | T3;
    text: string;
    runAs?: 'USER' | 'APP';
  }): Promise<{ permalink?: string }>;
};

export type RequestContextInfo = {
  postId?: T3;
  username?: string;
  postDay?: number;
};

const dayStatsKey = (day: number): string => `prismline:day:${day}:stats`;
const dayHistKey = (day: number): string => `prismline:day:${day}:hist`;
const dayLeaderboardKey = (day: number): string => `prismline:day:${day}:lb`;
const dayMetaKey = (day: number): string => `prismline:day:${day}:meta`;
const dayUserProgressKey = (day: number, username: string): string =>
  `prismline:day:${day}:user:${username}`;
const dayUserSharedKey = (day: number, username: string): string =>
  `prismline:day:${day}:shared:${username}`;
const userStreakKey = (username: string): string => `prismline:user:${username}:streak`;

const parseIntSafe = (raw: string | undefined | null, fallback = 0): number => {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const readUserStreak = async (
  store: RedisStore,
  username: string
): Promise<{ streak: number; bestStreak: number; lastCompletedDay: number }> => {
  if (!username || username === 'anonymous') {
    return { streak: 0, bestStreak: 0, lastCompletedDay: 0 };
  }
  const data = await store.hGetAll(userStreakKey(username));
  return {
    streak: parseIntSafe(data.streak, 0),
    bestStreak: parseIntSafe(data.bestStreak, 0),
    lastCompletedDay: parseIntSafe(data.lastCompletedDay, 0),
  };
};

const readCommunityStats = async (
  store: RedisStore,
  day: number
): Promise<DailyCommunityStats> => {
  const [statsHash, histHash, topEntries] = await Promise.all([
    store.hGetAll(dayStatsKey(day)),
    store.hGetAll(dayHistKey(day)),
    store.zRange(dayLeaderboardKey(day), 0, 9, { by: 'rank' }),
  ]);

  const totalCompletions = parseIntSafe(statsHash.completions, 0);
  const totalMovesSum = parseIntSafe(statsHash.totalMovesSum, 0);
  const averageMoves =
    totalCompletions > 0
      ? Math.round((totalMovesSum / totalCompletions) * 10) / 10
      : 0;

  const moveHistogram: Record<string, number> = {};
  for (const [bucket, countStr] of Object.entries(histHash)) {
    const count = parseIntSafe(countStr, 0);
    if (count > 0) {
      moveHistogram[bucket] = count;
    }
  }

  let leaderboard: LeaderboardEntry[] = [];
  if (topEntries.length > 0) {
    const members = topEntries.map((entry) => entry.member);
    const metaValues = await store.hMGet(dayMetaKey(day), members);
    leaderboard = topEntries.map((entry, idx) => {
      const rawMeta = metaValues[idx];
      let stars = 3;
      let streak = 1;
      if (rawMeta) {
        try {
          const parsed = JSON.parse(rawMeta) as { stars?: number; streak?: number };
          if (typeof parsed.stars === 'number') stars = parsed.stars;
          if (typeof parsed.streak === 'number') streak = parsed.streak;
        } catch {
          // Ignore malformed meta entries
        }
      }
      return {
        username: entry.member,
        totalMoves: entry.score,
        stars,
        streak,
      };
    });
  }

  return {
    totalCompletions,
    averageMoves,
    moveHistogram,
    leaderboard,
    isSimulated: false,
  };
};

export const getDailyState = async (
  store: RedisStore,
  ctx: RequestContextInfo,
  requestedDay?: number
): Promise<DailyApiResponse> => {
  const todayUtcDay = getUtcDayNumber();
  const day = clampDayNumber(requestedDay ?? ctx.postDay ?? todayUtcDay);
  const username = ctx.username ?? 'anonymous';
  const puzzle = getDailyTriplet(day);

  const [streakInfo, rawProgress, community] = await Promise.all([
    readUserStreak(store, username),
    username !== 'anonymous'
      ? store.get(dayUserProgressKey(day, username))
      : Promise.resolve(undefined),
    readCommunityStats(store, day),
  ]);

  let progress: PlayerDailyProgress | null = null;
  if (rawProgress) {
    try {
      progress = JSON.parse(rawProgress) as PlayerDailyProgress;
    } catch {
      progress = null;
    }
  }

  return {
    day,
    todayUtcDay,
    dateUtc: puzzle.dateUtc,
    username,
    postId: ctx.postId ?? null,
    streak: streakInfo.streak,
    bestStreak: streakInfo.bestStreak,
    puzzle,
    progress,
    community,
  };
};

export class ValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const submitDailyCompletion = async (
  store: RedisStore,
  ctx: RequestContextInfo,
  submission: CompleteStageSubmission
): Promise<CompleteApiResponse> => {
  const day = clampDayNumber(submission.day);
  const username = ctx.username ?? 'anonymous';
  const triplet = getDailyTriplet(day);

  if (
    !Array.isArray(submission.stageRotations) ||
    submission.stageRotations.length !== 3 ||
    !Array.isArray(submission.stageMoves) ||
    submission.stageMoves.length !== 3
  ) {
    throw new ValidationError('Submission must include all 3 completed stages');
  }

  const verifiedStageMoves: [number, number, number] = [0, 0, 0];
  for (let s = 0; s < 3; s++) {
    const stage = triplet.stages[s]!;
    const rots = submission.stageRotations[s]!;
    const submittedMoves = submission.stageMoves[s]!;

    const minReq = computeMinimumRotationMoves(stage.cells, rots);
    if (minReq === null) {
      throw new ValidationError(`Invalid rotation array for stage ${stage.label}`);
    }

    const sim = simulateStage(stage, rots);
    if (!sim.solved) {
      throw new ValidationError(
        `Stage ${stage.label} beams do not match all crystal receivers`
      );
    }

    const cleanMoves = Number.isFinite(submittedMoves)
      ? Math.max(Math.floor(submittedMoves), minReq)
      : minReq;
    verifiedStageMoves[s] = cleanMoves;
  }

  const totalMoves =
    verifiedStageMoves[0] + verifiedStageMoves[1] + verifiedStageMoves[2];
  const stagePars: [number, number, number] = [
    triplet.stages[0].par,
    triplet.stages[1].par,
    triplet.stages[2].par,
  ];
  const totalPar = stagePars[0] + stagePars[1] + stagePars[2];
  const stars = calculateStars(totalMoves, totalPar);

  const existingRaw =
    username !== 'anonymous'
      ? await store.get(dayUserProgressKey(day, username))
      : undefined;
  let existingProgress: PlayerDailyProgress | null = null;
  if (existingRaw) {
    try {
      existingProgress = JSON.parse(existingRaw) as PlayerDailyProgress;
    } catch {
      existingProgress = null;
    }
  }

  let streakInfo = await readUserStreak(store, username);
  const isFirstCompletion = existingProgress === null;

  if (username !== 'anonymous' && isFirstCompletion) {
    let nextStreak = 1;
    if (streakInfo.lastCompletedDay === day) {
      nextStreak = Math.max(1, streakInfo.streak);
    } else if (
      streakInfo.lastCompletedDay === day - 1 ||
      (day === 1 && streakInfo.lastCompletedDay === 365)
    ) {
      nextStreak = streakInfo.streak + 1;
    }
    const nextBest = Math.max(streakInfo.bestStreak, nextStreak);
    streakInfo = {
      streak: nextStreak,
      bestStreak: nextBest,
      lastCompletedDay: day,
    };
    await store.hSet(userStreakKey(username), {
      streak: String(nextStreak),
      bestStreak: String(nextBest),
      lastCompletedDay: String(day),
    });
  }

  const shareText = formatShareCommentText({
    day,
    stars,
    totalMoves,
    totalPar,
    stageMoves: verifiedStageMoves,
    stagePars,
    streak: streakInfo.streak,
    username,
  });

  const bestMovesForUser =
    existingProgress !== null
      ? Math.min(existingProgress.totalMoves, totalMoves)
      : totalMoves;
  const bestStarsForUser =
    existingProgress !== null
      ? (Math.max(existingProgress.stars, stars) as 1 | 2 | 3)
      : stars;

  const progress: PlayerDailyProgress = {
    completed: true,
    totalMoves: bestMovesForUser,
    stageMoves:
      existingProgress && existingProgress.totalMoves <= totalMoves
        ? existingProgress.stageMoves
        : verifiedStageMoves,
    stars: bestStarsForUser,
    sharedToReddit: existingProgress?.sharedToReddit ?? false,
    shareGrid: shareText,
  };

  if (username !== 'anonymous') {
    await store.set(dayUserProgressKey(day, username), JSON.stringify(progress));
    await store.zAdd(dayLeaderboardKey(day), {
      member: username,
      score: bestMovesForUser,
    });
    await store.hSet(dayMetaKey(day), {
      [username]: JSON.stringify({
        stars: bestStarsForUser,
        streak: streakInfo.streak,
        totalMoves: bestMovesForUser,
      }),
    });
  }

  if (isFirstCompletion) {
    await Promise.all([
      store.hIncrBy(dayStatsKey(day), 'completions', 1),
      store.hIncrBy(dayStatsKey(day), 'totalMovesSum', totalMoves),
      store.hIncrBy(dayHistKey(day), String(totalMoves), 1),
    ]);
  }

  const community = await readCommunityStats(store, day);

  return {
    ok: true,
    day,
    totalMoves: bestMovesForUser,
    totalPar,
    stars: bestStarsForUser,
    streak: streakInfo.streak,
    bestStreak: streakInfo.bestStreak,
    shareText,
    progress,
    community,
  };
};

export const shareResultComment = async (
  store: RedisStore,
  redditClient: RedditService,
  ctx: RequestContextInfo,
  dayInput: number
): Promise<ShareCommentResponse> => {
  const day = clampDayNumber(dayInput);
  const username = ctx.username ?? 'anonymous';

  if (!ctx.postId) {
    throw new ValidationError('Missing Reddit post context for comment sharing', 400);
  }
  if (username === 'anonymous') {
    throw new ValidationError('Sign in to Reddit to share results to comments', 401);
  }

  const rawProgress = await store.get(dayUserProgressKey(day, username));
  if (!rawProgress) {
    throw new ValidationError('Complete all 3 stages before sharing your result', 400);
  }

  const progress = JSON.parse(rawProgress) as PlayerDailyProgress;
  const alreadyFlag = await store.get(dayUserSharedKey(day, username));
  if (alreadyFlag === '1' || progress.sharedToReddit) {
    return {
      ok: true,
      alreadyShared: true,
      commentUrl: null,
      shareText: progress.shareGrid,
    };
  }

  let comment: { permalink?: string };
  try {
    comment = await redditClient.submitComment({
      id: ctx.postId,
      text: progress.shareGrid,
      runAs: 'USER',
    });
  } catch {
    comment = await redditClient.submitComment({
      id: ctx.postId,
      text: progress.shareGrid,
      runAs: 'APP',
    });
  }

  await store.set(dayUserSharedKey(day, username), '1');
  progress.sharedToReddit = true;
  await store.set(dayUserProgressKey(day, username), JSON.stringify(progress));

  return {
    ok: true,
    alreadyShared: false,
    commentUrl: comment.permalink ? `https://reddit.com${comment.permalink}` : null,
    shareText: progress.shareGrid,
  };
};
