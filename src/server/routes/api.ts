import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type { CompleteStageSubmission } from '../../shared/types.ts';
import {
  getDailyState,
  shareResultComment,
  submitDailyCompletion,
  ValidationError,
} from '../core/gameService.ts';
import type { RedditService, RedisStore, RequestContextInfo } from '../core/gameService.ts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export type ApiDeps = {
  store: RedisStore;
  redditClient: RedditService;
  getContext: () => Promise<RequestContextInfo>;
};

export const createApiRouter = (deps: ApiDeps): Hono => {
  const router = new Hono();

  router.get('/daily', async (c) => {
    try {
      const ctx = await deps.getContext();
      const dayParam = c.req.query('day');
      const requestedDay =
        dayParam !== undefined && dayParam !== ''
          ? Number.parseInt(dayParam, 10)
          : undefined;

      const payload = await getDailyState(
        deps.store,
        ctx,
        Number.isFinite(requestedDay) ? requestedDay : undefined
      );
      return c.json(payload, 200);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to load daily puzzle';
      return c.json<ErrorResponse>({ status: 'error', message }, 500);
    }
  });

  router.post('/complete', async (c) => {
    try {
      const ctx = await deps.getContext();
      const body = (await c.req.json()) as CompleteStageSubmission;
      const result = await submitDailyCompletion(deps.store, ctx, body);
      return c.json(result, 200);
    } catch (error) {
      if (error instanceof ValidationError) {
        return c.json<ErrorResponse>(
          { status: 'error', message: error.message },
          error.statusCode as 400
        );
      }
      const message =
        error instanceof Error ? error.message : 'Failed to verify completion';
      return c.json<ErrorResponse>({ status: 'error', message }, 400);
    }
  });

  router.post('/share-comment', async (c) => {
    try {
      const ctx = await deps.getContext();
      const body = (await c.req.json()) as { day?: number };
      const day = typeof body.day === 'number' ? body.day : (ctx.postDay ?? 1);
      const result = await shareResultComment(
        deps.store,
        deps.redditClient,
        ctx,
        day
      );
      return c.json(result, 200);
    } catch (error) {
      if (error instanceof ValidationError) {
        return c.json<ErrorResponse>(
          { status: 'error', message: error.message },
          error.statusCode as 400
        );
      }
      const message =
        error instanceof Error ? error.message : 'Failed to post Reddit comment';
      return c.json<ErrorResponse>({ status: 'error', message }, 500);
    }
  });

  return router;
};

const resolveRuntimeContext = async (): Promise<RequestContextInfo> => {
  const username = context.username ?? (await reddit.getCurrentUsername());
  const rawDay = context.postData?.day;
  const postDay = typeof rawDay === 'number' ? rawDay : undefined;
  return {
    postId: context.postId,
    username,
    postDay,
  };
};

export const api = createApiRouter({
  store: redis,
  redditClient: reddit,
  getContext: resolveRuntimeContext,
});
