import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, requireSuperAdmin, type AuthRequest } from '../../middleware/auth.ts';
import { requireTenantScope } from '../../middleware/tenant.ts';
import {
  listSchoolModules,
  updateSchoolModulesBulk,
  type ModuleToggleInput,
} from '../../modules/modulesRepo.ts';
import { MODULE_REGISTRY, type ModuleKey } from '../../modules/registry.ts';
import { validateBody } from '../middleware/validate.ts';

export const modulesRouter = Router();

const updateModulesSchema = z.object({
  modules: z
    .array(
      z.object({
        moduleKey: z.string().trim().min(1).max(60),
        enabled: z.boolean(),
        settings: z.record(z.string(), z.unknown()).optional(),
      })
    )
    .min(1, 'Provide at least one module update.')
    .max(30),
});

modulesRouter.get('/modules/registry', requireAuth, (_req: AuthRequest, res) => {
  res.json({ modules: MODULE_REGISTRY });
});

modulesRouter.get(
  '/schools/:schoolId/modules',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher', 'bursar'),
  async (req: AuthRequest, res, next) => {
    try {
      const data = await listSchoolModules(req.schoolId!);
      res.json({
        registry: MODULE_REGISTRY,
        ...data,
      });
    } catch (err) {
      next(err);
    }
  }
);

modulesRouter.put(
  '/schools/:schoolId/modules',
  requireAuth,
  requireTenantScope,
  requireRoles('school_admin'),
  validateBody(updateModulesSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as { modules: Array<{ moduleKey: string; enabled: boolean; settings?: Record<string, unknown> }> };
      const result = await updateSchoolModulesBulk(
        req.schoolId!,
        body.modules as ModuleToggleInput[],
        {
          uid: dbUser.uid,
          email: dbUser.email,
          role: dbUser.schoolRole,
        }
      );
      res.json({
        registry: MODULE_REGISTRY,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  }
);

modulesRouter.get(
  '/platform/schools/:targetSchoolId/modules',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res, next) => {
    try {
      const data = await listSchoolModules(req.params.targetSchoolId);
      res.json({
        registry: MODULE_REGISTRY,
        ...data,
      });
    } catch (err) {
      next(err);
    }
  }
);

modulesRouter.put(
  '/platform/schools/:targetSchoolId/modules',
  requireAuth,
  requireSuperAdmin,
  validateBody(updateModulesSchema),
  async (req: AuthRequest, res, next) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body as { modules: Array<{ moduleKey: string; enabled: boolean; settings?: Record<string, unknown> }> };
      const result = await updateSchoolModulesBulk(
        req.params.targetSchoolId,
        body.modules.map((m) => ({
          moduleKey: m.moduleKey as ModuleKey,
          enabled: m.enabled,
          settings: m.settings,
        })),
        {
          uid: dbUser.uid,
          email: dbUser.email,
          role: 'super_admin',
        }
      );
      res.json({
        registry: MODULE_REGISTRY,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  }
);
