import { Router } from 'express';
import {
  getOrInitSchoolIdCardDesign,
  listSchoolQrManagementData,
  prepareStudentIdCards,
  upsertSchoolIdCardDesign,
} from '../../db/idCardsAndParentsRepo.ts';
import { recordAuditLog } from '../../db/repository.ts';
import { idCardDesignSchema, prepareIdCardsSchema } from '../../lib/validationSchemas.ts';
import { requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { requireModule } from '../../middleware/moduleGate.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import { validateBody } from '../middleware/validate.ts';
import { getRequestOrigin } from '../utils/requestContext.ts';

export const idCardsRouter = Router();

idCardsRouter.get(
  '/schools/:schoolId/id-card-design',
  requireAuth,
  requireTenantScope,
  requireModule('id_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const design = await getOrInitSchoolIdCardDesign(req.schoolId!);
      res.json({ design });
    } catch (error: unknown) {
      next(error);
    }
  }
);

idCardsRouter.put(
  '/schools/:schoolId/id-card-design',
  requireAuth,
  requireTenantScope,
  requireModule('id_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(idCardDesignSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const design = await upsertSchoolIdCardDesign(
        req.schoolId!,
        req.body as Parameters<typeof upsertSchoolIdCardDesign>[1],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );
      await recordAuditLog({
        userId: dbUser.uid,
        userEmail: dbUser.email,
        userRole: dbUser.schoolRole,
        schoolId: req.schoolId!,
        action: 'ID_CARD_DESIGN_UPDATED',
        details: `Updated ID card design template (${design.templateId}) and uniform colours (${design.primaryColor}, ${design.secondaryColor}, ${design.accentColor}).`,
      });
      res.json({ design });
    } catch (error: unknown) {
      next(error);
    }
  }
);

idCardsRouter.post(
  '/schools/:schoolId/id-cards/prepare',
  requireAuth,
  requireTenantScope,
  requireModule('id_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  validateBody(prepareIdCardsSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const body = req.body as {
        classId?: string;
        studentIds?: string[];
        recordAudit?: boolean;
      };
      const dbUser = req.dbUser!;
      const payload = await prepareStudentIdCards(
        req.schoolId!,
        {
          classId: body.classId,
          studentIds: body.studentIds,
          origin: getRequestOrigin(req),
        },
        {
          uid: dbUser.uid,
          email: dbUser.email,
          staffId: dbUser.staffId,
          name: dbUser.name,
          role: dbUser.schoolRole,
        }
      );
      if (body.recordAudit) {
        await recordAuditLog({
          userId: dbUser.uid,
          userEmail: dbUser.email,
          userRole: dbUser.schoolRole,
          schoolId: req.schoolId!,
          action: 'ID_CARDS_GENERATED',
          details: `Prepared ${payload.cards.length} student ID card(s)${body.classId ? ` for class ${body.classId}` : ''}.`,
        });
      }
      res.json(payload);
    } catch (error: unknown) {
      next(error);
    }
  }
);

idCardsRouter.get(
  '/schools/:schoolId/qr-codes',
  requireAuth,
  requireTenantScope,
  requireModule('id_cards'),
  requireRoles('school_admin', 'dos', 'headteacher'),
  async (req: AuthRequest, res, next) => {
    try {
      const data = await listSchoolQrManagementData(req.schoolId!, getRequestOrigin(req));
      res.json(data);
    } catch (error: unknown) {
      next(error);
    }
  }
);
