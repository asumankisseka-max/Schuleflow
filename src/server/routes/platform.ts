import { Router } from 'express';
import {
  createPlatformInvoiceDraft,
  deletePlatformInvoiceDraft,
  deleteSchoolTenant,
  generateTermlyInvoiceForSchool,
  getSuperAdminContact,
  issuePlatformInvoice,
  listAllSchoolsWithStats,
  listPlatformAuditLogs,
  listPlatformInvoices,
  recordAuditLog,
  updatePlatformInvoiceDraft,
  updatePlatformInvoiceStatus,
  updateSchoolSubscription,
  updateSuperAdminContact,
} from '../../db/repository.ts';
import {
  provisionNewSchoolTenant,
  resetCloudDatabaseToPreviewBaseline,
  type OnboardSchoolInput,
} from '../../db/seed.ts';
import { getAuthContextByUid } from '../../db/users.ts';
import {
  onboardSchoolSchema,
  platformInvoiceDraftSchema,
  platformInvoiceStatusSchema,
  platformInvoiceUpdateSchema,
  superAdminContactSchema,
  updateSchoolSubscriptionSchema,
} from '../../lib/validationSchemas.ts';
import { requireAuth, requireSuperAdmin, type AuthRequest } from '../../middleware/auth.ts';
import { validateBody } from '../middleware/validate.ts';

export const platformRouter = Router();

platformRouter.use('/platform', requireAuth, requireSuperAdmin);

platformRouter.get('/platform/schools', async (_req: AuthRequest, res, next) => {
  try {
    const schoolsList = await listAllSchoolsWithStats();
    res.json({ schools: schoolsList });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.post(
  '/platform/schools',
  validateBody(onboardSchoolSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as OnboardSchoolInput;
      const created = await provisionNewSchoolTenant(body);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: created.id,
        action: 'SCHOOL_ONBOARDED',
        details: `Onboarded ${created.name} (Reg: ${created.ministryRegNo}, ${created.district}), status: ${created.subscriptionStatus}, primary admin: ${body.adminEmail.trim().toLowerCase()}.`,
      });
      res.status(201).json({ school: created });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.post(
  '/platform/schools/:targetSchoolId/invoices/generate',
  async (req: AuthRequest, res, next) => {
    try {
      const { targetSchoolId } = req.params;
      const invoice = await generateTermlyInvoiceForSchool(targetSchoolId);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: targetSchoolId,
        action: 'TERM_INVOICE_ISSUED',
        details: `Issued ${invoice.termName} ${invoice.academicYear} invoice (${invoice.invoiceNumber || invoice.id}) for ${invoice.activeStudentsCount} active students (UGX ${invoice.totalAmountUgx.toLocaleString()}).`,
      });
      res.status(201).json({ invoice });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.get('/platform/contact', async (_req: AuthRequest, res, next) => {
  try {
    const contact = await getSuperAdminContact();
    res.json({ contact });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.put(
  '/platform/contact',
  validateBody(superAdminContactSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const contact = await updateSuperAdminContact(
        req.body as Parameters<typeof updateSuperAdminContact>[0],
        req.dbUser!.uid
      );
      const refreshedAuth = await getAuthContextByUid(req.dbUser!.uid);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: null,
        action: 'SUPER_ADMIN_CONTACT_UPDATED',
        details: `Updated Super Admin profile & contact details (${contact.name} · ${contact.phone} · ${contact.email}).`,
      });
      res.json({
        contact,
        ...(refreshedAuth?.profile ? { updatedProfile: refreshedAuth.profile } : {}),
      });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.get('/platform/invoices', async (_req: AuthRequest, res, next) => {
  try {
    const invoices = await listPlatformInvoices();
    res.json({ invoices });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.post(
  '/platform/invoices',
  validateBody(platformInvoiceDraftSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as Parameters<typeof createPlatformInvoiceDraft>[0];
      const invoice = await createPlatformInvoiceDraft(body);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: invoice.schoolId,
        action: body.action === 'issue' ? 'INVOICE_ISSUED' : 'INVOICE_DRAFTED',
        details: `${body.action === 'issue' ? 'Issued' : 'Drafted'} invoice ${invoice.invoiceNumber || invoice.id} ("${invoice.title}") for ${invoice.schoolName || invoice.schoolId} — UGX ${invoice.totalAmountUgx.toLocaleString()}.`,
      });
      res.status(201).json({ invoice });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.patch(
  '/platform/invoices/:invoiceId',
  validateBody(platformInvoiceUpdateSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as Parameters<typeof updatePlatformInvoiceDraft>[1];
      const { invoiceId } = req.params;
      const invoice = await updatePlatformInvoiceDraft(invoiceId, body);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: invoice.schoolId,
        action: body.action === 'issue' ? 'INVOICE_ISSUED' : 'INVOICE_DRAFT_UPDATED',
        details: `${body.action === 'issue' ? 'Issued' : 'Updated draft'} invoice ${invoice.invoiceNumber || invoice.id} ("${invoice.title}") — UGX ${invoice.totalAmountUgx.toLocaleString()}.`,
      });
      res.json({ invoice });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.post('/platform/invoices/:invoiceId/issue', async (req: AuthRequest, res, next) => {
  try {
    const { invoiceId } = req.params;
    const invoice = await issuePlatformInvoice(invoiceId);
    await recordAuditLog({
      userId: req.dbUser!.uid,
      userEmail: req.dbUser!.email,
      userRole: 'super_admin',
      schoolId: invoice.schoolId,
      action: 'INVOICE_ISSUED',
      details: `Issued invoice ${invoice.invoiceNumber || invoice.id} ("${invoice.title}") to ${invoice.schoolName || invoice.schoolId} — UGX ${invoice.totalAmountUgx.toLocaleString()}.`,
    });
    res.json({ invoice });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.patch(
  '/platform/invoices/:invoiceId/status',
  validateBody(platformInvoiceStatusSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const { status } = req.body as { status: 'paid' | 'pending' | 'overdue' };
      const { invoiceId } = req.params;
      const invoice = await updatePlatformInvoiceStatus(invoiceId, status);
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: invoice.schoolId,
        action: 'INVOICE_STATUS_UPDATED',
        details: `Marked invoice ${invoice.invoiceNumber || invoice.id} as ${status.toUpperCase()}.`,
      });
      res.json({ invoice });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.delete('/platform/invoices/:invoiceId', async (req: AuthRequest, res, next) => {
  try {
    const { invoiceId } = req.params;
    const deleted = await deletePlatformInvoiceDraft(invoiceId);
    await recordAuditLog({
      userId: req.dbUser!.uid,
      userEmail: req.dbUser!.email,
      userRole: 'super_admin',
      schoolId: deleted.schoolId,
      action: 'INVOICE_DRAFT_DELETED',
      details: `Deleted draft invoice ${deleted.id}.`,
    });
    res.json({ ok: true, deleted });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.patch(
  '/platform/schools/:targetSchoolId',
  validateBody(updateSchoolSubscriptionSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const { targetSchoolId } = req.params;
      const updated = await updateSchoolSubscription(
        targetSchoolId,
        req.body as Parameters<typeof updateSchoolSubscription>[1]
      );
      if (!updated) {
        return res.status(404).json({ error: 'School tenant not found.' });
      }
      await recordAuditLog({
        userId: req.dbUser!.uid,
        userEmail: req.dbUser!.email,
        userRole: 'super_admin',
        schoolId: updated.id,
        action: 'LICENSE_UPDATED',
        details: `Updated ${updated.name}: status=${updated.subscriptionStatus}, plan=${updated.plan}, expires=${updated.licenseExpiresAt.slice(0, 10)}.`,
      });
      res.json({ school: updated });
    } catch (error: unknown) {
      next(error);
    }
  }
);

platformRouter.delete('/platform/schools/:targetSchoolId', async (req: AuthRequest, res, next) => {
  try {
    const { targetSchoolId } = req.params;
    const deleted = await deleteSchoolTenant(targetSchoolId);
    if (!deleted) {
      return res.status(404).json({ error: 'School tenant not found.' });
    }
    await recordAuditLog({
      userId: req.dbUser!.uid,
      userEmail: req.dbUser!.email,
      userRole: 'super_admin',
      schoolId: null,
      action: 'SCHOOL_DELETED',
      details: `Permanently deleted school "${deleted.name}" (${deleted.subdomain}.schuleflow.ug, Reg: ${deleted.ministryRegNo}) and all associated tenant records.`,
    });
    res.json({ ok: true, deleted });
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.get('/platform/audit-logs', async (req: AuthRequest, res, next) => {
  try {
    const rawLimit = req.query.limit ? Number(req.query.limit) : 80;
    const rawPage = req.query.page ? Number(req.query.page) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 80;
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : undefined;
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const result = await listPlatformAuditLogs({
      limit,
      page,
      schoolId: schoolId || undefined,
      action: action || undefined,
      search: search || undefined,
    });
    res.json(result);
  } catch (error: unknown) {
    next(error);
  }
});

platformRouter.post('/platform/reset-baseline', async (req: AuthRequest, res, next) => {
  try {
    if (process.env.DISABLE_BASELINE_RESET?.trim().toLowerCase() === 'true') {
      return res.status(403).json({
        error: 'Database baseline reset is disabled by server configuration.',
      });
    }
    const confirmText =
      typeof req.body?.confirmText === 'string' ? req.body.confirmText.trim().toUpperCase() : '';
    if (confirmText !== 'RESET') {
      return res.status(400).json({
        error:
          'Please type RESET exactly to confirm resetting the database to the preview baseline.',
      });
    }
    const result = await resetCloudDatabaseToPreviewBaseline();
    await recordAuditLog({
      userId: req.dbUser!.uid,
      userEmail: req.dbUser!.email,
      userRole: 'super_admin',
      schoolId: result.schoolId,
      action: 'DATABASE_RESET_TO_PREVIEW_BASELINE',
      details: `Reset Cloud SQL database to clean preview baseline (${result.schoolName}, ${result.schoolCode}).`,
    });
    res.json({ ok: true, ...result });
  } catch (error: unknown) {
    next(error);
  }
});
