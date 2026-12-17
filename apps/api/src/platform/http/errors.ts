import type { ErrorCode } from '@bh/contracts/errors';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    if (details !== undefined) this.details = details;
  }
}

export const notFound = (what = 'resource'): AppError => new AppError('not_found', 404, `${what} not found`);
export const conflict = (message: string, details?: unknown): AppError =>
  new AppError('conflict', 409, message, details);
export const unauthorized = (): AppError => new AppError('unauthorized', 401, 'authentication required');
export const badRequest = (message: string, issues?: unknown): AppError =>
  new AppError('validation_error', 400, message, issues);
