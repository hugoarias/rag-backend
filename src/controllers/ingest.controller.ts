import type { Request, Response, NextFunction } from 'express';
import { IngestService } from '../services/ingest.service';
import { AppError } from '../types';
import { config } from '../config';
import type { IngestRequest, IngestResult } from '../types';

const ingestService = new IngestService();

export async function ingestController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as IngestRequest;
    const paths = body.paths && body.paths.length > 0 ? body.paths : [config.ingest.docsDir];

    if (!Array.isArray(paths)) {
      throw new AppError(400, '`paths` must be an array of file or directory paths');
    }

    const result: IngestResult = await ingestService.ingestPaths(paths);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
