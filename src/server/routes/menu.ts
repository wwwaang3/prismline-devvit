import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { getUtcDayNumber } from '../../shared/dates.ts';
import { createDailyPost } from '../core/post.ts';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error('Error creating daily PRISMLINE post:', error);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create PRISMLINE daily post',
      },
      400
    );
  }
});

menu.post('/post-custom-day', async (c) => {
  const today = getUtcDayNumber();
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'customDayForm',
        form: {
          title: 'Create Archive Day PRISMLINE Post',
          acceptLabel: 'Publish Post',
          fields: [
            {
              name: 'day',
              label: 'Day Number (1 - 365)',
              type: 'number',
              defaultValue: today,
              required: true,
            },
          ],
        },
      },
    },
    200
  );
});
