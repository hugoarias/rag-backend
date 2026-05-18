import { Router } from 'express';
import multer from 'multer';
import { ingestController } from '../controllers/ingest.controller';

const upload = multer({ storage: multer.memoryStorage() });

export const ingestRouter = Router();

ingestRouter.post('/', upload.array('files'), ingestController);
