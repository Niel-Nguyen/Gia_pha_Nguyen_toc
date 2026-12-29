import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

export const SESSION_COOKIE_NAME = 'webdev_app_session';

export interface SessionClaims {
  openId: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
  exp?: number;
  localDev?: boolean;
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

function encodeBase64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Verifies an HS256 JWT issued by Manus OAuth using constant-time HMAC comparison.
 * Returns null if secret is missing, signature fails, format is invalid, or token expired.
 */
export function verifySessionJwt(token: string, secret: string): SessionClaims | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  try {
    const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256') return null;

    const expectedSig = createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const actualSig = decodeBase64Url(sigB64);

    if (expectedSig.length !== actualSig.length) return null;
    if (!timingSafeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as Record<
      string,
      unknown
    >;

    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
      return null;
    }

    const openId =
      typeof payload.openId === 'string'
        ? payload.openId
        : typeof payload.sub === 'string'
          ? payload.sub
          : '';
    if (!openId) return null;

    return {
      openId,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      avatarUrl: typeof payload.avatarUrl === 'string' ? payload.avatarUrl : undefined,
      exp: typeof payload.exp === 'number' ? payload.exp : undefined,
      localDev: payload.localDev === true,
    };
  } catch {
    return null;
  }
}

/**
 * Helper for signing test HS256 JWTs inside automated test suites only.
 */
export function signSessionJwt(claims: SessionClaims, secret: string): string {
  const header = encodeBase64Url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = encodeBase64Url(Buffer.from(JSON.stringify(claims)));
  const signature = encodeBase64Url(
    createHmac('sha256', secret).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${signature}`;
}

export function extractSessionClaims(
  request: FastifyRequest,
  jwtSecret: string,
): SessionClaims | null {
  if (!jwtSecret) return null;
  const cookies = parseCookieHeader(request.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionJwt(token, jwtSecret);
}
