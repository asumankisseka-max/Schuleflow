import type express from 'express';
import { isProductionRuntime } from '../../lib/passwordAuth.ts';

export function isSecureRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const fwdProto = req.headers['x-forwarded-proto'];
  if (typeof fwdProto === 'string' && fwdProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  const host = (req.hostname || '').toLowerCase();
  return isProductionRuntime() && host !== 'localhost' && host !== '127.0.0.1';
}

export function getRequestOrigin(req: express.Request): string {
  const fwdProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '';
  const proto = fwdProto || (isSecureRequest(req) ? 'https' : req.protocol || 'http');
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') || req.headers.host;
  return host ? `${proto}://${host}` : '';
}

export function shouldAllowEmbeddedIframe(): boolean {
  if (process.env.EMBEDDED_MODE === 'true') return true;
  if (process.env.EMBEDDED_MODE === 'false') return false;
  return !isProductionRuntime();
}

export function getSessionCookieOptions(req: express.Request, maxAge?: number) {
  const secure = isSecureRequest(req);
  const embedded = shouldAllowEmbeddedIframe();
  const useCrossSiteNone = embedded && secure;
  return {
    httpOnly: true,
    sameSite: (useCrossSiteNone ? 'none' : 'lax') as 'none' | 'lax',
    secure,
    ...(useCrossSiteNone ? { partitioned: true } : {}),
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}
