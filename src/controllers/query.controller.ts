import type { Request, Response, NextFunction } from 'express';
import { RagService } from '../services/rag.service';
import { AppError } from '../types';
import type { QueryRequest, QueryResult } from '../types';

const ragService = new RagService();

export async function queryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as QueryRequest;

    if (!body.question || typeof body.question !== 'string' || body.question.trim() === '') {
      throw new AppError(400, '`question` is required and must be a non-empty string');
    }

    const question = body.question.trim();
    const wantsStream = req.headers.accept === 'text/event-stream';

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      const sources = await ragService.queryStream(question, (token) => {
        res.write(`event: token\ndata: ${token}\n\n`);
      });

      res.write(`event: sources\ndata: ${JSON.stringify(sources)}\n\n`);
      res.write(`event: done\ndata: {}\n\n`);
      res.end();
    } else {
      const result: QueryResult = await ragService.query(question);
      res.status(200).json(result);
    }
  } catch (err) {
    if (res.headersSent) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred';
      res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    } else {
      next(err);
    }
  }
}
