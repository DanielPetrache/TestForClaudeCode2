import { z } from 'zod';

/** Body of POST /v1/auth/login. Strict: unknown keys are rejected (mass assignment). */
export const LoginRequest = z.strictObject({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1024),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const AuthUser = z.object({
  id: z.uuid(),
  email: z.string(),
});
export type AuthUser = z.infer<typeof AuthUser>;

export const LoginResponse = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  user: AuthUser,
  companyId: z.uuid(),
});
export type LoginResponse = z.infer<typeof LoginResponse>;

export const MeResponse = z.object({
  user: AuthUser,
  companyId: z.uuid(),
  role: z.literal('owner'),
});
export type MeResponse = z.infer<typeof MeResponse>;
