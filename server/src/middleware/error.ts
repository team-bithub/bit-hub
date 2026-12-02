import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { HttpError } from '../lib/http';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Route not found' });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: `Invalid ${err.path}` });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }
  // Upload problems on sign-up (file too large, too many files).
  if (err instanceof multer.MulterError) {
    const error = err.code === 'LIMIT_FILE_SIZE' ? 'ID card image must be 5 MB or smaller' : err.message;
    res.status(400).json({ error, details: { code: 'ID_CARD_INVALID' } });
    return;
  }
  // Unique index hit that slipped past an explicit check (e.g. two sign-ups racing).
  if (err?.code === 11000) {
    res.status(409).json({ error: 'That record already exists', details: { code: 'DUPLICATE' } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
};
