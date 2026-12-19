import { randomUUID } from 'node:crypto';
import express from 'express';
import { AppError } from '../db/repository.ts';
import { ensurePersistentSessionSecret } from '../db/seed.ts';
import { assertProductionSecrets, isProductionRuntime } from '../lib/passwordAuth.ts';
import { SESSION_COOKIE_NAME, type AuthRequest } from '../middleware/auth.ts';
import { apiMutationRateLimiter } from '../middleware/rateLimit.ts';
import { admissionsRouter } from './routes/admissions.ts';
import { attendanceRouter } from './routes/attendance.ts';
import { authRouter } from './routes/auth.ts';
import { examsRouter } from './routes/exams.ts';
import { feesRouter } from './routes/fees.ts';
import { guardiansRouter } from './routes/guardians.ts';
import { idCardsRouter } from './routes/idCards.ts';
import { marksheetsRouter } from './routes/marksheets.ts';
import { modulesRouter } from './routes/modules.ts';
import { parentsRouter } from './routes/parents.ts';
import { platformRouter } from './routes/platform.ts';
import { publicRouter } from './routes/public.ts';
import { reportsRouter } from './routes/reports.ts';
import { schoolsRouter } from './routes/schools.ts';
import { studentsRouter } from './routes/students.ts';
import { isSecureRequest, shouldAllowEmbeddedIframe } from './utils/requestContext.ts';

if (process.env.NETLIFY || process.env.VERCEL) {
  assertProductionSecrets();
}

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req: AuthRequest, res, next) => {
    const incoming =
      typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
    const requestId = incoming && /^[a-zA-Z0-9._-]{4,64}$/.test(incoming) ? incoming : randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      if (process.env.TEST_MODE === 'true') return;
      const rawPath = req.originalUrl || req.url;
      if (!rawPath.startsWith('/api/')) return;
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      console.log(
        JSON.stringify({
          type: 'http_request',
          requestId,
          method: req.method,
          path: rawPath.split('?')[0],
          statusCode: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
          ...(req.schoolId ? { schoolId: req.schoolId } : {}),
          ...(req.user?.uid ? { uid: req.user.uid } : {}),
        })
      );
    });

    next();
  });

  app.use(express.json({ limit: '10mb' }));

  app.use((req, res, next) => {
    const embedded = shouldAllowEmbeddedIframe();
    const frameAncestors = embedded
      ? "'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com"
      : "'self'";

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    if (!embedded) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }
    if (isSecureRequest(req) || isProductionRuntime()) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy-Report-Only',
      `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors ${frameAncestors}`
    );
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
    next();
  });

  app.use('/api', async (_req, _res, next) => {
    try {
      await ensurePersistentSessionSecret();
      next();
    } catch (err) {
      next(err);
    }
  });

  const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  app.use('/api/v1', apiMutationRateLimiter, (req, res, next) => {
    if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
      return next();
    }

    const expectedHost = (
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '') ||
      req.headers.host ||
      ''
    ).toLowerCase();

    const configuredOrigin = process.env.CORS_ORIGIN?.trim().toLowerCase();
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';

    const isAllowedOrigin = (rawOrigin: string): boolean => {
      try {
        const parsed = new URL(rawOrigin);
        if (configuredOrigin && parsed.origin.toLowerCase() === configuredOrigin) {
          return true;
        }
        return Boolean(expectedHost && parsed.host.toLowerCase() === expectedHost);
      } catch {
        return false;
      }
    };

    if (originHeader && originHeader !== 'null') {
      if (!isAllowedOrigin(originHeader)) {
        return res.status(403).json({
          error: 'Forbidden: Cross-origin state-changing request rejected.',
        });
      }
    } else if (originHeader === 'null') {
      return res.status(403).json({
        error: 'Forbidden: Untrusted null origin rejected.',
      });
    }

    const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
    const hasCookie = Boolean(req.headers.cookie?.includes(`${SESSION_COOKIE_NAME}=`));
    const hasCustomClientHeader = req.headers['x-requested-with'] === 'SchuleFlow-Client';
    if (hasCookie && !hasBearer && !hasCustomClientHeader && !originHeader) {
      const referer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
      if (!referer || !isAllowedOrigin(referer)) {
        return res.status(403).json({
          error: 'Forbidden: Missing CSRF verification header or trusted origin.',
        });
      }
    }

    next();
  });

  app.use('/api/v1', authRouter);
  app.use('/api/v1', platformRouter);
  app.use('/api/v1', modulesRouter);
  app.use('/api/v1', schoolsRouter);
  app.use('/api/v1', studentsRouter);
  app.use('/api/v1', examsRouter);
  app.use('/api/v1', marksheetsRouter);
  app.use('/api/v1', reportsRouter);
  app.use('/api/v1', idCardsRouter);
  app.use('/api/v1', parentsRouter);
  app.use('/api/v1', guardiansRouter);
  app.use('/api/v1', attendanceRouter);
  app.use('/api/v1', feesRouter);
  app.use('/api/v1', admissionsRouter);
  app.use('/api/v1', publicRouter);

  app.all('/api/*', (req: AuthRequest, res) => {
    res.status(404).json({ error: 'API endpoint not found.', requestId: req.requestId });
  });

  app.use((err: unknown, req: AuthRequest, res: express.Response, _next: express.NextFunction) => {
    const requestId = req.requestId || randomUUID();
    if (
      err instanceof SyntaxError &&
      typeof (err as { status?: unknown }).status === 'number' &&
      (err as { status?: number }).status === 400 &&
      'body' in err
    ) {
      return res.status(400).json({ error: 'Invalid JSON payload.', requestId });
    }
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: err.message,
        ...(err.code ? { code: err.code } : {}),
        requestId,
      });
    }
    console.error('[UnhandledAPIError]', {
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      error:
        err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err,
    });
    if (res.headersSent) {
      return;
    }
    return res.status(500).json({
      error: 'Something went wrong',
      requestId,
    });
  });

  return app;
}

const app = createApp();
export default app;
