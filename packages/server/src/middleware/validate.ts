import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { z } from 'zod';
import { formatValidationError, type ValidationErrorDetail } from '../lib/errors';

export interface ValidateSchemas<
  TBody extends z.ZodTypeAny | undefined = z.ZodTypeAny | undefined,
  TParams extends z.ZodTypeAny | undefined = z.ZodTypeAny | undefined,
  TQuery extends z.ZodTypeAny | undefined = z.ZodTypeAny | undefined,
> {
  body?: TBody;
  params?: TParams;
  query?: TQuery;
}

export interface ValidatedRequest<TBody = any, TParams = any, TQuery = any> extends Request {
  validated?: {
    body?: TBody;
    params?: TParams;
    query?: TQuery;
  };
}

function toDetails(issues: readonly z.core.$ZodIssue[], source: string): ValidationErrorDetail[] {
  return issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join('.') : source,
    message: issue.message,
  }));
}

/**
 * Validates req.body, req.params, and/or req.query with Zod schemas.
 * Returns HTTP 400 with `{ error: "Validation failed", details: [{ path, message }] }` on failure.
 * Note: Express 5 exposes `req.query` as a getter-only property, so parsed values are stored
 * on `req.validated` (and `req.body` is replaced with its parsed value when a body schema is provided).
 */
export function validate(schemas: ValidateSchemas): RequestHandler {
  return (req: ValidatedRequest, res: Response, next: NextFunction): void => {
    const details: ValidationErrorDetail[] = [];
    const validated: NonNullable<ValidatedRequest['validated']> = {};

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (!result.success) {
        details.push(...toDetails(result.error.issues, 'body'));
      } else {
        req.body = result.data;
        validated.body = result.data;
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params ?? {});
      if (!result.success) {
        details.push(...toDetails(result.error.issues, 'params'));
      } else {
        validated.params = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query ?? {});
      if (!result.success) {
        details.push(...toDetails(result.error.issues, 'query'));
      } else {
        validated.query = result.data;
      }
    }

    if (details.length > 0) {
      res.status(400).json(formatValidationError(details));
      return;
    }

    req.validated = validated;
    next();
  };
}
