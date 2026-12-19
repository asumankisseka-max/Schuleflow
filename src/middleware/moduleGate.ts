import type { NextFunction, Response } from 'express';
import type { AuthRequest } from './auth.ts';
import { isSchoolModuleEnabled } from '../modules/modulesRepo.ts';
import { MODULE_MAP, type ModuleKey } from '../modules/registry.ts';

export function requireModule(moduleKey: ModuleKey) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const schoolId = req.schoolId || req.params.schoolId || req.dbUser?.schoolId;
      if (!schoolId) {
        return res.status(400).json({ error: 'School context is required to verify module access.' });
      }
      const enabled = await isSchoolModuleEnabled(schoolId, moduleKey);
      if (!enabled) {
        const label = MODULE_MAP[moduleKey]?.label || moduleKey;
        return res.status(403).json({
          error: `The "${label}" module is currently turned off for this school. A School Administrator can enable it under Settings → Modules.`,
          code: 'MODULE_DISABLED',
          moduleKey,
        });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
