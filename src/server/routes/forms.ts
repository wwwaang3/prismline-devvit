import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { clampDayNumber } from '../../shared/dates.ts';
import { createDailyPost } from '../core/post.ts';

type CustomDayFormValues = {
  day?: number;
};

export const forms = new Hono();

forms.post('/custom-day-submit', async (c) => {
  try {
    const body = (await c.req.json()) as CustomDayFormValues;
    const day = clampDayNumber(typeof body.day === 'number' ? body.day : 1);
    const post = await createDailyPost({ day });

    return c.json<UiResponse>(
      {
        showToast: {
          text: `Published PRISMLINE Day #${day}!`,
          appearance: 'success',
        },
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error('Error handling custom day form:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to publish archive day post',
      },
      400
    );
  }
});
