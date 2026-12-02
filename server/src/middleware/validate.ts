import type { RequestHandler } from 'express';
import { z } from 'zod';
import { badRequest } from '../lib/http';

// Validates req.body against a zod schema and replaces it with the parsed (trimmed, typed) value.
export function validateBody<T extends z.ZodType>(schema: T): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) throw badRequest('Invalid input', z.flattenError(result.error).fieldErrors);
    req.body = result.data;
    next();
  };
}

// Parses req.query with a schema and stores the result on res.locals.query (req.query is read-only in Express 5).
export function validateQuery<T extends z.ZodType>(schema: T): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) throw badRequest('Invalid query', z.flattenError(result.error).fieldErrors);
    res.locals.query = result.data;
    next();
  };
}
