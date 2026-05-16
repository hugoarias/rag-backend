import { Router } from 'express';
import { queryController } from '../controllers/query.controller';

export const queryRouter = Router();

queryRouter.post('/', queryController);
