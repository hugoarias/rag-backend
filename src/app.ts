import express from 'express';
import cors from 'cors';
import { config } from './config';
import { ingestRouter } from './routes/ingest.route';
import { queryRouter } from './routes/query.route';
import { errorHandler } from './middleware/errorHandler';

export const app = express();

app.use(cors({ origin: config.cors.origin }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/ingest', ingestRouter);
app.use('/query', queryRouter);

// Error handler must be last
app.use(errorHandler);
