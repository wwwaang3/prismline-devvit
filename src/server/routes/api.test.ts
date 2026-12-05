import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApiRouter } from './api.ts';
import type { RedisStore, RedditService, RequestContextInfo } from '../core/gameService.ts';
import { getDailyTriplet } from '../../shared/generator.ts';
import { solveStageMinMoves } from '../../shared/engine.ts';
import type {
  CompleteApiResponse,
  DailyApiResponse,
  ShareCommentResponse,
} from '../../shared/types.ts';

class MemoryRedisStore implements RedisStore {
  private readonly strings = new Map<string, string>();
  private readonly hashes = new Map<string, Map<string, string>>();
  private readonly zsets = new Map<string, Map<string, number>>();

  async get(key: string): Promise<string | undefined> {
    return this.strings.get(key);
  }

  async set(key: string, value: string): Promise<string> {
    this.strings.set(key, value);
    return 'OK';
  }

  async hGet(key: string, field: string): Promise<string | undefined> {
    return this.hashes.get(key)?.get(field);
  }

  async hMGet(key: string, fields: string[]): Promise<(string | null)[]> {
    const h = this.hashes.get(key);
    return fields.map((f) => h?.get(f) ?? null);
  }

  async hSet(key: string, fieldValues: Record<string, string>): Promise<number> {
    let h = this.hashes.get(key);
    if (!h) {
      h = new Map();
      this.hashes.set(key, h);
    }
    let added = 0;
    for (const [k, v] of Object.entries(fieldValues)) {
      if (!h.has(k)) added++;
      h.set(k, v);
    }
    return added;
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const h = this.hashes.get(key);
    if (!h) return {};
    return Object.fromEntries(h.entries());
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    let h = this.hashes.get(key);
    if (!h) {
      h = new Map();
      this.hashes.set(key, h);
    }
    const prev = Number.parseInt(h.get(field) ?? '0', 10);
    const next = prev + value;
    h.set(field, String(next));
    return next;
  }

  async zAdd(
    key: string,
    ...members: Array<{ member: string; score: number }>
  ): Promise<number> {
    let z = this.zsets.get(key);
    if (!z) {
      z = new Map();
      this.zsets.set(key, z);
    }
    let added = 0;
    for (const item of members) {
      if (!z.has(item.member)) added++;
      z.set(item.member, item.score);
    }
    return added;
  }

  async zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean }
  ): Promise<Array<{ member: string; score: number }>> {
    const z = this.zsets.get(key);
    if (!z) return [];
    const entries = Array.from(z.entries()).map(([member, score]) => ({
      member,
      score,
    }));
    entries.sort((a, b) =>
      options?.reverse ? b.score - a.score : a.score - b.score
    );
    const s = typeof start === 'number' ? start : 0;
    const e = typeof stop === 'number' ? stop : entries.length - 1;
    return entries.slice(s, e + 1);
  }
}

describe('Devvit Server API Routes', () => {
  it('verifies solutions server-side, clamps forged low move counts, updates streaks & leaderboard, and guards 1-comment-per-day share', async () => {
    const store = new MemoryRedisStore();
    const postedComments: Array<{ id: string; text: string; runAs?: string }> = [];
    const redditMock: RedditService = {
      async submitComment(opts) {
        if (opts.runAs === 'USER') {
          throw new Error('USER consent not granted');
        }
        postedComments.push(opts);
        return { permalink: '/r/prismline/comments/abc/comment/xyz' };
      },
    };

    let currentCtx: RequestContextInfo = {
      postId: 't3_demo123',
      username: 'optic_ace',
      postDay: 10,
    };

    const api = createApiRouter({
      store,
      redditClient: redditMock,
      getContext: async () => currentCtx,
    });

    // 1. GET /daily returns Day #10
    const dailyRes = await api.request('/daily?day=10');
    assert.equal(dailyRes.status, 200);
    const dailyData = (await dailyRes.json()) as DailyApiResponse;
    assert.equal(dailyData.day, 10);
    assert.equal(dailyData.username, 'optic_ace');
    assert.equal(dailyData.progress, null);

    // 2. Reject unsolved submission
    const badComplete = await api.request('/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: 10,
        stageRotations: [[0], [0], [0]],
        stageMoves: [1, 1, 1],
      }),
    });
    assert.equal(badComplete.status, 400);

    // 3. Solve Day 10 deterministically and submit with forged moves = [0, 0, 0]
    const d10 = getDailyTriplet(10);
    const sols10 = d10.stages.map((st) => solveStageMinMoves(st.size, st.cells));
    const optTotal10 =
      sols10[0]!.optimalMoves + sols10[1]!.optimalMoves + sols10[2]!.optimalMoves;

    const okComplete = await api.request('/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: 10,
        stageRotations: [
          sols10[0]!.solutionRotations,
          sols10[1]!.solutionRotations,
          sols10[2]!.solutionRotations,
        ],
        stageMoves: [0, 0, 0], // forged! server must clamp to minRequiredMoves
      }),
    });
    assert.equal(okComplete.status, 200);
    const completeData = (await okComplete.json()) as CompleteApiResponse;
    assert.equal(completeData.totalMoves, optTotal10);
    assert.equal(completeData.stars, 3);
    assert.equal(completeData.streak, 1);
    assert.equal(completeData.bestStreak, 1);
    assert.equal(completeData.community.totalCompletions, 1);
    assert.equal(completeData.community.leaderboard[0]?.username, 'optic_ace');

    // 4. Share to Reddit comment (falls back cleanly from USER -> APP and sets 1-per-day guard)
    const shareRes1 = await api.request('/share-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 10 }),
    });
    assert.equal(shareRes1.status, 200);
    const shareData1 = (await shareRes1.json()) as ShareCommentResponse;
    assert.equal(shareData1.alreadyShared, false);
    assert.equal(postedComments.length, 1);
    assert.match(postedComments[0]!.text, /PRISMLINE Day #10/);

    // Duplicate share attempt does NOT post a second Reddit comment
    const shareRes2 = await api.request('/share-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: 10 }),
    });
    const shareData2 = (await shareRes2.json()) as ShareCommentResponse;
    assert.equal(shareData2.alreadyShared, true);
    assert.equal(postedComments.length, 1);

    // 5. Solve consecutive Day #11 -> streak increments to 2
    currentCtx = { postId: 't3_demo124', username: 'optic_ace', postDay: 11 };
    const d11 = getDailyTriplet(11);
    const sols11 = d11.stages.map((st) => solveStageMinMoves(st.size, st.cells));
    const complete11Res = await api.request('/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        day: 11,
        stageRotations: [
          sols11[0]!.solutionRotations,
          sols11[1]!.solutionRotations,
          sols11[2]!.solutionRotations,
        ],
        stageMoves: sols11.map((s) => s.optimalMoves),
      }),
    });
    const complete11Data = (await complete11Res.json()) as CompleteApiResponse;
    assert.equal(complete11Data.streak, 2);
    assert.equal(complete11Data.bestStreak, 2);
  });
});
