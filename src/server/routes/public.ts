import { sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import {
  activateParentAccountSelfService,
  getPublicQrPreview,
} from '../../db/idCardsAndParentsRepo.ts';
import { listAllSchoolsWithStats, verifySignedReportCard } from '../../db/repository.ts';
import { toParentSessionProfile } from '../../db/users.ts';
import { signSessionToken, verifyReportVerifyToken } from '../../lib/passwordAuth.ts';
import { publicParentActivateSchema } from '../../lib/validationSchemas.ts';
import { checkSchoolSubscriptionGate, SESSION_COOKIE_NAME } from '../../middleware/auth.ts';
import { lookupRateLimiter, parentActivationRateLimiter } from '../../middleware/rateLimit.ts';
import { validateBody } from '../middleware/validate.ts';
import { getSessionCookieOptions } from '../utils/requestContext.ts';

export const publicRouter = Router();

publicRouter.get('/health', async (_req, res) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.execute(sql`SELECT 1`),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Database health probe timed out')), 2500);
      }),
    ]);
    res.json({ ok: true, database: 'connected' });
  } catch (error) {
    console.error('[HealthCheckFailed]', error);
    res.status(503).json({ ok: false, database: 'unavailable' });
  } finally {
    if (timer) clearTimeout(timer);
  }
});

publicRouter.get('/public/verify-report', lookupRateLimiter, async (req, res, next) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!token || token.length > 1500 || !verifyReportVerifyToken(token)) {
      return res.status(400).json({
        valid: false,
        error: 'Report card verification token is invalid or tampered.',
      });
    }
    const verified = await verifySignedReportCard(token);
    if (!verified) {
      return res.status(404).json({
        valid: false,
        error: 'Report card record could not be found.',
      });
    }
    res.json(verified);
  } catch (error: unknown) {
    next(error);
  }
});

publicRouter.get('/public/qr-preview', lookupRateLimiter, async (req, res, next) => {
  try {
    const typeParam =
      req.query.type === 'student' ? 'student' : req.query.type === 'report' ? 'report' : null;
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!typeParam || !token) {
      return res.status(400).json({
        valid: false,
        type: typeParam || 'report',
        qrStatus: 'invalid',
        message: 'Missing QR type or verification token.',
        school: null,
      });
    }
    const preview = await getPublicQrPreview({ type: typeParam, token });
    res.json(preview);
  } catch (error: unknown) {
    next(error);
  }
});

publicRouter.post(
  '/public/parent/activate',
  parentActivationRateLimiter,
  validateBody(publicParentActivateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as Parameters<typeof activateParentAccountSelfService>[0];
      const activated = await activateParentAccountSelfService(body);
      const profile = toParentSessionProfile(activated.parent, activated.schoolCode);

      const gate = await checkSchoolSubscriptionGate(activated.schoolId);
      if (!gate.allowed && !gate.expired) {
        return res.status(403).json({
          error: gate.reason || 'School workspace is currently unavailable.',
        });
      }

      const token = signSessionToken({
        uid: profile.uid,
        email: profile.email,
        name: profile.name,
        globalRole: profile.globalRole,
        accountType: 'parent',
        schoolId: profile.schoolId,
        role: profile.schoolRole,
        schoolRole: profile.schoolRole,
      });

      res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 7 * 24 * 60 * 60 * 1000));

      const allSchools = await listAllSchoolsWithStats();
      const accessibleSchools = allSchools.filter((s) => s.id === profile.schoolId);

      res.json({
        ok: true,
        token,
        user: profile,
        schools: accessibleSchools,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);
