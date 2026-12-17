import type { FastifyRequest } from 'fastify';
import { unauthorized } from '../http/errors';

/** Who is calling and for which company. Every repository function takes this (RESEARCH Pattern 5). */
export interface CompanyContext {
  userId: string;
  companyId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    ctx?: CompanyContext | null;
  }
}

export function requireCtx(req: FastifyRequest): CompanyContext {
  if (!req.ctx) throw unauthorized();
  return req.ctx;
}
