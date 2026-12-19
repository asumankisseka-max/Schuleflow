import { Router } from 'express';
import { listAllSchoolsWithStats, recordAuditLog } from '../../db/repository.ts';
import {
  authenticateWithCredentials,
  changeAuthenticatedUserPassword,
  lookupRecoverableAccount,
  lookupSchoolByCode,
  resetPasswordWithRecoveryToken,
  revokeUserSessionsByUid,
  verifyRecoveryIdentity,
} from '../../db/users.ts';
import {
  signSessionToken,
  verifyRecoveryToken,
  verifySessionToken,
} from '../../lib/passwordAuth.ts';
import {
  changePasswordSchema,
  loginSchema,
  recoveryLookupSchema,
  recoveryRequestAdminSchema,
  recoveryResetPasswordSchema,
  recoveryVerifySchema,
} from '../../lib/validationSchemas.ts';
import {
  SESSION_COOKIE_NAME,
  checkSchoolSubscriptionGate,
  extractSessionToken,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  loginRateLimiter,
  lookupRateLimiter,
  recoveryRateLimiter,
} from '../../middleware/rateLimit.ts';
import { validateBody } from '../middleware/validate.ts';
import { getSessionCookieOptions } from '../utils/requestContext.ts';

export const authRouter = Router();

authRouter.get('/auth/school-lookup', lookupRateLimiter, async (req, res, next) => {
  try {
    const rawCode = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!rawCode) {
      return res.status(400).json({ error: 'School Code is required.' });
    }
    const school = await lookupSchoolByCode(rawCode);
    if (!school) {
      return res.status(404).json({ error: 'No registered school matches that School Code.' });
    }
    res.json({ school });
  } catch (error: unknown) {
    next(error);
  }
});

authRouter.post(
  '/auth/login',
  loginRateLimiter,
  validateBody(loginSchema),
  async (req, res, next) => {
    try {
      const { schoolCode, identifier, password } = req.body as {
        schoolCode?: string;
        identifier: string;
        password: string;
      };

      const dbUser = await authenticateWithCredentials({
        schoolCode: schoolCode?.trim() ? schoolCode : undefined,
        identifier,
        password,
      });

      if (!dbUser) {
        return res.status(401).json({
          error: 'Invalid login credentials. Check your ID/email and password.',
        });
      }

      if (dbUser.globalRole !== 'super_admin') {
        const gate = await checkSchoolSubscriptionGate(dbUser.schoolId);
        if (!gate.allowed && !gate.expired) {
          await recordAuditLog({
            userId: dbUser.uid,
            userEmail: dbUser.email,
            userRole: dbUser.schoolRole,
            schoolId: dbUser.schoolId,
            action: 'LOGIN_BLOCKED_SUBSCRIPTION',
            details: gate.reason || 'Subscription gatekeeper denied login.',
          });
          return res.status(403).json({
            error: gate.reason || 'School subscription is suspended.',
          });
        }
      }

      const token = signSessionToken({
        userId: dbUser.userId,
        uid: dbUser.uid,
        staffId: dbUser.staffId,
        email: dbUser.email,
        name: dbUser.name,
        globalRole: dbUser.globalRole,
        schoolId: dbUser.globalRole === 'super_admin' ? null : dbUser.schoolId,
        role: dbUser.schoolRole,
        schoolRole: dbUser.schoolRole,
      });

      res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req, 7 * 24 * 60 * 60 * 1000));

      const allSchools = await listAllSchoolsWithStats();
      const accessibleSchools =
        dbUser.globalRole === 'super_admin'
          ? allSchools
          : allSchools.filter((s) => s.id === dbUser.schoolId);

      await recordAuditLog({
        userId: dbUser.uid,
        userEmail: dbUser.email,
        userRole: dbUser.globalRole === 'super_admin' ? 'super_admin' : dbUser.schoolRole,
        schoolId: dbUser.globalRole === 'super_admin' ? null : dbUser.schoolId,
        action: 'USER_LOGIN',
        details: `${dbUser.name}${dbUser.staffId ? ` (${dbUser.staffId})` : ''} signed in (${dbUser.globalRole === 'super_admin' ? 'Platform Super Admin' : dbUser.schoolRole}).`,
      });

      res.json({
        token,
        user: dbUser,
        schools: accessibleSchools,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

authRouter.post('/auth/logout', async (req, res, next) => {
  try {
    const token = extractSessionToken(req);
    if (token) {
      const session = verifySessionToken(token);
      if (session?.uid) {
        await revokeUserSessionsByUid(session.uid);
      }
    }
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(req));
    res.json({ ok: true });
  } catch (error: unknown) {
    next(error);
  }
});

authRouter.post('/auth/sync', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const dbUser = req.dbUser!;
    const allSchools = await listAllSchoolsWithStats();
    const accessibleSchools =
      dbUser.globalRole === 'super_admin'
        ? allSchools
        : allSchools.filter((s) => s.id === dbUser.schoolId);

    await recordAuditLog({
      userId: dbUser.uid,
      userEmail: dbUser.email,
      userRole: dbUser.globalRole === 'super_admin' ? 'super_admin' : dbUser.schoolRole,
      schoolId: dbUser.globalRole === 'super_admin' ? null : dbUser.schoolId,
      action: 'SESSION_AUTHENTICATED',
      details: `${dbUser.name} authenticated session (${dbUser.globalRole === 'super_admin' ? 'super_admin' : dbUser.schoolRole}).`,
    });

    res.json({
      user: dbUser,
      schools: accessibleSchools,
    });
  } catch (error: unknown) {
    next(error);
  }
});

authRouter.post(
  '/auth/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body as {
        currentPassword: string;
        newPassword: string;
      };
      const dbUser = req.dbUser!;
      const updatedUser = await changeAuthenticatedUserPassword({
        uid: dbUser.uid,
        email: dbUser.email,
        schoolId: dbUser.globalRole === 'super_admin' ? null : dbUser.schoolId,
        currentPassword,
        newPassword,
      });

      const refreshedToken = signSessionToken({
        userId: updatedUser.userId,
        uid: updatedUser.uid,
        staffId: updatedUser.staffId,
        email: updatedUser.email,
        name: updatedUser.name,
        globalRole: updatedUser.globalRole,
        schoolId: updatedUser.globalRole === 'super_admin' ? null : updatedUser.schoolId,
        role: updatedUser.schoolRole,
        schoolRole: updatedUser.schoolRole,
        iat: Math.max(Date.now(), updatedUser.sessionValidAfterMs + 1),
      });

      res.cookie(
        SESSION_COOKIE_NAME,
        refreshedToken,
        getSessionCookieOptions(req, 7 * 24 * 60 * 60 * 1000)
      );

      await recordAuditLog({
        userId: updatedUser.uid,
        userEmail: updatedUser.email,
        userRole: updatedUser.globalRole === 'super_admin' ? 'super_admin' : updatedUser.schoolRole,
        schoolId: updatedUser.globalRole === 'super_admin' ? null : updatedUser.schoolId,
        action: 'PASSWORD_CHANGED',
        details: `${updatedUser.name} updated their personal account password.`,
      });

      res.json({ token: refreshedToken, user: updatedUser });
    } catch (error: unknown) {
      next(error);
    }
  }
);

authRouter.post(
  '/auth/recover/lookup',
  recoveryRateLimiter,
  validateBody(recoveryLookupSchema),
  async (req, res, next) => {
    try {
      const { identifier, schoolCode, fullName } = req.body as {
        identifier: string;
        schoolCode?: string;
        fullName?: string;
      };
      const found = await lookupRecoverableAccount({ identifier, schoolCode, fullName });
      if (!found) {
        return res.status(404).json({
          error:
            'No matching account was found. Double-check your details or contact your School Administrator.',
        });
      }
      res.json(found);
    } catch (error: unknown) {
      next(error);
    }
  }
);

authRouter.post(
  '/auth/recover/verify',
  recoveryRateLimiter,
  validateBody(recoveryVerifySchema, {
    fallbackError: 'Verification details are required to unlock your login information.',
  }),
  async (req, res, next) => {
    try {
      const { recoveryToken, verification } = req.body as {
        recoveryToken: string;
        verification: string;
      };
      const result = await verifyRecoveryIdentity(recoveryToken, verification);
      if (!result) {
        return res.status(401).json({
          error: 'Verification did not match our records for this account.',
        });
      }

      await recordAuditLog({
        userId: result.account.email,
        userEmail: result.account.email,
        userRole: result.account.roleLabel,
        schoolId: result.account.schoolId,
        action: 'LOGIN_INFO_RECOVERED',
        details: `${result.account.name} verified identity and recovered login information.`,
      });

      res.json(result);
    } catch (error: unknown) {
      next(error);
    }
  }
);

authRouter.post(
  '/auth/recover/reset-password',
  recoveryRateLimiter,
  validateBody(recoveryResetPasswordSchema),
  async (req, res, next) => {
    try {
      const { resetToken, newPassword } = req.body as {
        resetToken: string;
        newPassword: string;
      };
      const updated = await resetPasswordWithRecoveryToken(resetToken, newPassword);
      if (!updated) {
        return res.status(401).json({
          error: 'Recovery session expired or already used. Please restart account recovery.',
        });
      }

      await recordAuditLog({
        userId: updated.uid,
        userEmail: updated.email,
        userRole: updated.role,
        schoolId: updated.schoolId,
        action: 'PASSWORD_RESET_COMPLETED',
        details: `Password reset completed via self-service login recovery for ${updated.email}.`,
      });

      res.json({
        ok: true,
        email: updated.email,
        phone: updated.phone,
        username: updated.username,
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

authRouter.post(
  '/auth/recover/request-admin',
  recoveryRateLimiter,
  validateBody(recoveryRequestAdminSchema),
  async (req, res, next) => {
    try {
      const { recoveryToken, note } = req.body as {
        recoveryToken: string;
        note?: string;
      };
      const payload = await verifyRecoveryToken(recoveryToken, 'lookup_verify');
      if (!payload) {
        return res.status(401).json({ error: 'Recovery session expired. Please search again.' });
      }

      await recordAuditLog({
        userId: payload.email,
        userEmail: payload.email,
        userRole: 'recovery_requester',
        schoolId: payload.schoolId,
        action: 'ACCOUNT_RECOVERY_REQUESTED',
        details: `User requested administrator-assisted credential recovery for ${payload.email}${note?.trim() ? `: ${note.trim()}` : '.'}`,
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      next(error);
    }
  }
);
