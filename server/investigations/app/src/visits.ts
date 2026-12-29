import type { NextFunction, Request, Response } from 'express';
import { pool, sendError } from './database.ts';

/** Вошедший человек: записываем, когда он был на сайте последний раз. */
export async function markVisit(req: Request, res: Response, next: NextFunction) {
  const guest = /guest=(\d+)/.exec(req.headers.cookie ?? '')?.[1];
  if (!guest) return next();
  try {
    await pool.query('UPDATE guests SET last_seen = now() WHERE id = $1', [guest]);
  } catch (error) {
    return sendError(res, error as Error);
  }
  next();
}
