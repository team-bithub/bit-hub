import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { ID_CARD, type ApiError } from '@bithub/shared';
import { HttpError } from '../utils/HttpError.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ApiError = {
    error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` },
  };
  res.status(404).json(body);
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const send = (status: number, error: ApiError['error']) => res.status(status).json({ error });

  if (err instanceof HttpError) {
    return send(err.status, { code: err.code, message: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    return send(400, {
      code: 'VALIDATION_ERROR',
      message: err.issues[0]?.message ?? 'Invalid input',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `ID card image must be ${ID_CARD.MAX_MB} MB or smaller`
        : err.message;
    return send(400, { code: 'ID_CARD_INVALID', message });
  }
  // Malformed JSON body from express.json().
  if (err?.type === 'entity.parse.failed') {
    return send(400, { code: 'VALIDATION_ERROR', message: 'Malformed JSON body' });
  }
  // Mongo duplicate key that slipped past the explicit checks (e.g. a race).
  if (err?.code === 11000) {
    return send(409, { code: 'CONFLICT', message: 'That record already exists' });
  }

  console.error(err);
  return send(500, { code: 'INTERNAL', message: 'Something went wrong' });
};
