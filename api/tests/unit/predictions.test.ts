import { describe, expect, it } from 'vitest';
import {
  createPredictionSchema,
  getBucketForRuns,
  getNeighbourBuckets,
  scoreBucket,
} from '../../src/modules/predictions/predictions.schema.js';
import {
  createLeaderboardPublisher,
  type PredictionsService,
} from '../../src/modules/predictions/predictions.service.js';

describe('predictions schema, bucket scoring, and async leaderboard publisher', () => {
  it('validates prediction payloads strictly', () => {
    expect(
      createPredictionSchema.parse({ innings: 1, over: 7, bucket: '6-10' }),
    ).toEqual({ innings: 1, over: 7, bucket: '6-10' });

    expect(
      createPredictionSchema.safeParse({ innings: 0, over: 1, bucket: '0-5' }).success,
    ).toBe(false);
    expect(
      createPredictionSchema.safeParse({ innings: 1, over: 21, bucket: '0-5' }).success,
    ).toBe(false);
    expect(
      createPredictionSchema.safeParse({ innings: 1, over: 1.5, bucket: '0-5' }).success,
    ).toBe(false);
    expect(
      createPredictionSchema.safeParse({ innings: 1, over: 1, bucket: '12+' }).success,
    ).toBe(false);
  });

  it('computes exact (10), neighbouring (3), and opposite (0) bucket scores across boundaries', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(24)).toBe('11+');

    expect(getNeighbourBuckets('0-5')).toEqual(['6-10']);
    expect(getNeighbourBuckets('6-10')).toEqual(['0-5', '11+']);
    expect(getNeighbourBuckets('11+')).toEqual(['6-10']);

    expect(scoreBucket('0-5', 0)).toBe(10);
    expect(scoreBucket('6-10', 5)).toBe(3);
    expect(scoreBucket('11+', 5)).toBe(0);

    expect(scoreBucket('6-10', 8)).toBe(10);
    expect(scoreBucket('0-5', 8)).toBe(3);
    expect(scoreBucket('11+', 8)).toBe(3);

    expect(scoreBucket('11+', 15)).toBe(10);
    expect(scoreBucket('6-10', 15)).toBe(3);
    expect(scoreBucket('0-5', 15)).toBe(0);
  });

  it('publishes leaderboard asynchronously without blocking callers and catches errors', async () => {
    let failNext = true;
    const broadcasts: Array<{ matchId: string; entries: Array<{ name: string; points: number }> }> = [];
    const errors: unknown[] = [];

    const stubService: PredictionsService = {
      async placePrediction() {
        throw new Error('unused');
      },
      async getLeaderboard() {
        await new Promise((r) => setTimeout(r, 20));
        if (failNext) {
          throw new Error('transient leaderboard read error');
        }
        return [{ name: 'Asha', points: 10 }];
      },
    };

    const publish = createLeaderboardPublisher({
      predictionsService: stubService,
      broadcast: (matchId, msg) => broadcasts.push({ matchId, entries: msg.entries }),
      onError: (err) => errors.push(err),
    });

    // Should return synchronously immediately and swallow/report error cleanly.
    publish('demo');
    expect(broadcasts).toEqual([]);
    await new Promise((r) => setTimeout(r, 40));
    expect(errors).toHaveLength(1);
    expect(broadcasts).toEqual([]);

    failNext = false;
    publish('demo');
    await new Promise((r) => setTimeout(r, 40));
    expect(broadcasts).toEqual([
      { matchId: 'demo', entries: [{ name: 'Asha', points: 10 }] },
    ]);
  });
});
