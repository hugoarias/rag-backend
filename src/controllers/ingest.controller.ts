import type { Request, Response, NextFunction } from 'express';
import { IngestService } from '../services/ingest.service';
import { AppError } from '../types';

const ingestService = new IngestService();

export async function ingestController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const files = req.files as Express.Multer.File[] | undefined;

    if (!files || files.length === 0) {
      throw new AppError(400, 'At least one file must be uploaded via the `files` field');
    }

    const result = await ingestService.ingestFiles(files);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
