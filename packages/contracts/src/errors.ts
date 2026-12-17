import { z } from 'zod';

/** Stable machine-readable error codes. Messages are English; Romanian text is a client concern. */
export const ErrorCode = z.enum([
  'validation_error',
  'unauthorized',
  'invalid_credentials',
  'not_found',
  'conflict',
  'fiscal_lock',
  'series_in_use',
  'no_regime_on_date',
  'rate_limited',
  'not_ready',
  'internal_error',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorResponse = z.object({
  error: ErrorCode,
  message: z.string(),
  issues: z.unknown().optional(),
  details: z.unknown().optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
