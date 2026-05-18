import type { Request, Response, NextFunction } from 'express';
import { queryController } from '../../src/controllers/query.controller';
import { RagService } from '../../src/services/rag.service';

jest.mock('../../src/services/rag.service');
const MockRagService = RagService as jest.MockedClass<typeof RagService>;

function mockRes(headersSent = false): jest.Mocked<Response> {
  return {
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn(),
    end: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
    headersSent,
  } as unknown as jest.Mocked<Response>;
}

function mockReq(body: object, headers: Record<string, string> = {}): Request {
  return { body, headers } as unknown as Request;
}

describe('queryController', () => {
  // The controller creates `new RagService()` at module load time.
  // We capture that instance once; clearMocks clears call history but keeps the ref.
  let mockRag: jest.Mocked<RagService>;
  const next = jest.fn() as unknown as NextFunction;

  beforeAll(() => {
    mockRag = MockRagService.mock.instances[0] as jest.Mocked<RagService>;
  });

  describe('validation', () => {
    it('calls next with 400 AppError when question is missing', async () => {
      const res = mockRes();
      await queryController(mockReq({}), res, next);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    });

    it('calls next with 400 AppError when question is empty string', async () => {
      const res = mockRes();
      await queryController(mockReq({ question: '   ' }), res, next);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    });
  });

  describe('non-streaming (JSON) path', () => {
    it('returns JSON result', async () => {
      const res = mockRes();
      mockRag.query.mockResolvedValueOnce({ answer: 'The answer', sources: [] });
      await queryController(mockReq({ question: 'test?' }), res, next);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ answer: 'The answer', sources: [] });
    });

    it('calls next on service error', async () => {
      const res = mockRes();
      mockRag.query.mockRejectedValueOnce(new Error('service down'));
      await queryController(mockReq({ question: 'test?' }), res, next);
      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  describe('streaming (SSE) path', () => {
    const streamHeaders = { accept: 'text/event-stream' };

    it('sets SSE headers and streams tokens', async () => {
      const res = mockRes();
      mockRag.queryStream.mockImplementationOnce(async (_q, onChunk) => {
        onChunk('Hello ');
        onChunk('world');
        return [];
      });

      await queryController(mockReq({ question: 'test?' }, streamHeaders), res, next);

      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
      expect(res.flushHeaders).toHaveBeenCalled();
      expect(res.write).toHaveBeenCalledWith(expect.stringContaining('Hello '));
      expect(res.end).toHaveBeenCalled();
    });

    it('writes sources and done events after streaming', async () => {
      const res = mockRes();
      mockRag.queryStream.mockResolvedValueOnce([{ file: 'doc.md', chunk: 'Hello' }]);

      await queryController(mockReq({ question: 'test?' }, streamHeaders), res, next);

      const writes = (res.write as jest.Mock).mock.calls.map((c: string[]) => c[0] as string);
      expect(writes.some((w) => w.includes('sources'))).toBe(true);
      expect(writes.some((w) => w.includes('done'))).toBe(true);
    });

    it('sends SSE error event and ends response when error occurs after headers sent', async () => {
      const res = mockRes(true);
      mockRag.queryStream.mockRejectedValueOnce(new Error('stream failed'));

      await queryController(mockReq({ question: 'test?' }, streamHeaders), res, next);

      expect(res.write).toHaveBeenCalledWith(expect.stringContaining('error'));
      expect(res.end).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('sends generic error message when a non-Error is thrown after headers sent', async () => {
      const res = mockRes(true);
      mockRag.queryStream.mockRejectedValueOnce('unexpected string throw');

      await queryController(mockReq({ question: 'test?' }, streamHeaders), res, next);

      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('An unexpected error occurred'),
      );
      expect(res.end).toHaveBeenCalled();
    });
  });
});
