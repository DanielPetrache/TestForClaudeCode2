/** Every pg-boss queue. Later phases add their own (PDF, email, e-Factura). */
export const QUEUES = {
  purgeRefreshTokens: 'maintenance.purge-refresh-tokens',
  systemPing: 'system.ping',
} as const;
