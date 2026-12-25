import { z } from 'zod';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export const createPredictionSchema = z.object({
  innings: z
    .number({ required_error: 'innings is required', invalid_type_error: 'innings must be an integer' })
    .int('innings must be an integer')
    .min(1, 'innings must be at least 1'),
  over: z
    .number({ required_error: 'over is required', invalid_type_error: 'over must be an integer' })
    .int('over must be an integer')
    .min(1, 'over must be between 1 and 20')
    .max(20, 'over must be between 1 and 20'),
  bucket: z.enum(PREDICTION_BUCKETS, {
    required_error: 'bucket is required',
    invalid_type_error: 'bucket must be 0-5, 6-10, or 11+',
  }),
});

export type CreatePredictionInput = z.infer<typeof createPredictionSchema>;

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) {
    return '0-5';
  }
  if (runs <= 10) {
    return '6-10';
  }
  return '11+';
}

export function getNeighbourBuckets(bucket: PredictionBucket): PredictionBucket[] {
  if (bucket === '0-5') {
    return ['6-10'];
  }
  if (bucket === '6-10') {
    return ['0-5', '11+'];
  }
  return ['6-10'];
}

export function scoreBucket(
  predicted: PredictionBucket,
  actualRuns: number,
): 0 | 3 | 10 {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predicted === actualBucket) {
    return 10;
  }
  if (getNeighbourBuckets(actualBucket).includes(predicted)) {
    return 3;
  }
  return 0;
}
