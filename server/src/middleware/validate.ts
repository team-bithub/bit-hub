import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

/** Parses `req.body` with a zod schema and replaces it with the parsed (trimmed, coerced) value. */
export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    // A ZodError thrown here becomes a 400 VALIDATION_ERROR in the error handler.
    req.body = schema.parse(req.body ?? {});
    next();
  };
}
