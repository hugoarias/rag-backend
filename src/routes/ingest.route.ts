import { Router } from 'express';
import { ingestController } from '../controllers/ingest.controller';

export const ingestRouter = Router();

ingestRouter.post('/', ingestController);
