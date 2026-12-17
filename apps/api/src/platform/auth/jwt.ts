import { jwtVerify, SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../../config';
import { unauthorized } from '../http/errors';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const secretKey = (config: AppConfig): Uint8Array => new TextEncoder().encode(config.jwtSecret);

/** Signs a 15-minute HS256 access token (D-10). Claims: sub = user id, cid = company id. */
export async function signAccessToken(
  claims: { sub: string; cid: string },
  config: AppConfig,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ACCESS_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ cid: claims.cid })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.sub)
    .setIssuer(config.jwtIssuer)
    .setAudience(config.jwtAudience)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .setJti(randomUUID())
    .sign(secretKey(config));
  return { token, expiresAt: new Date(exp * 1000) };
}

/**
 * Verifies signature (HS256 only), issuer, audience and expiry. Any failure becomes a 401.
 * `now` defaults to the real clock; the auth plugin passes the app clock.
 */
export async function verifyAccessToken(
  token: string,
  config: AppConfig,
  now?: Date,
): Promise<{ sub: string; cid: string }> {
  try {
    const { payload } = await jwtVerify(token, secretKey(config), {
      algorithms: ['HS256'],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      ...(now ? { currentDate: now } : {}),
    });
    const cid = payload['cid'];
    if (typeof payload.sub !== 'string' || typeof cid !== 'string') throw new Error('missing claims');
    return { sub: payload.sub, cid };
  } catch {
    throw unauthorized();
  }
}
