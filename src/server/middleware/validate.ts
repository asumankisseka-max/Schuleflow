import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { ValidationAppError } from '../../lib/errors.ts';
import { parseWithSchema } from '../../lib/validationSchemas.ts';

export function validateBody<T>(
  schema: z.ZodType<T>,
  options?: {
    fallbackError?: string;
    mapInput?: (req: Request) => unknown;
  }
) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const raw = options?.mapInput ? options.mapInput(req) : (req.body ?? {});
    const parsed = parseWithSchema(schema, raw);
    if (parsed.ok === false) {
      return next(new ValidationAppError(options?.fallbackError || parsed.error));
    }
    req.body = parsed.data;
    next();
  };
}
