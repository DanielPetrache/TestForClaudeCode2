import { z } from 'zod';

/** GET /health: liveness plus the server's current Europe/Bucharest calendar date. */
export const HealthResponse = z.object({
  status: z.literal('ok'),
  today: z.iso.date(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** GET /ready: database reachable, number of migrations applied. */
export const ReadyResponse = z.object({
  status: z.literal('ready'),
  migrations: z.number().int().min(0),
});
export type ReadyResponse = z.infer<typeof ReadyResponse>;
