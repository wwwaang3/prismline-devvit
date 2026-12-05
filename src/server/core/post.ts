import { context, reddit } from '@devvit/web/server';
import { clampDayNumber, getUtcDayNumber } from '../../shared/dates.ts';
import { getDailyTriplet } from '../../shared/generator.ts';

export type CreateDailyPostOptions = {
  day?: number;
  subredditName?: string;
};

export const createDailyPost = async (opts: CreateDailyPostOptions = {}) => {
  const day = opts.day !== undefined ? clampDayNumber(opts.day) : getUtcDayNumber();
  const triplet = getDailyTriplet(day);
  const totalPar =
    triplet.stages[0].par + triplet.stages[1].par + triplet.stages[2].par;
  const subredditName = opts.subredditName ?? context.subredditName;

  return await reddit.submitCustomPost({
    subredditName,
    title: `PRISMLINE Day #${day}: ${triplet.title} (Par ${totalPar})`,
    entry: 'default',
    postData: {
      day,
      title: triplet.title,
      dateUtc: triplet.dateUtc,
      totalPar,
    },
    textFallback: {
      text: `Play PRISMLINE Day #${day} — ${triplet.title} (3-stage daily optical prism puzzle, Par ${totalPar}) on Reddit!`,
    },
  });
};
