import type { Request, Response, NextFunction } from 'express';
import { errorHandler } from '../../src/middleware/errorHandler';
import { AppError } from '../../src/types';

function mockRes(headersSent = false): jest.Mocked<Response> {
  return {
    headersSent,
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  } as unknown as jest.Mocked<Response>;
}

const req = {} as Request;
const next: NextFunction = jest.fn();

describe('errorHandler', () => {
  it('responds with statusCode and message for AppError', () => {
    const res = mockRes();
    errorHandler(new AppError(404, 'Not found'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Not found' });
  });

  it('responds with 500 and message for generic Error', () => {
    const res = mockRes();
    errorHandler(new Error('boom'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'boom' });
  });

  it('responds with 500 and generic message for unknown error types', () => {
    const res = mockRes();
    errorHandler('some string error', req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'An unexpected error occurred' });
  });

  it('does nothing when headers have already been sent', () => {
    const res = mockRes(true);
    errorHandler(new Error('late error'), req, res, next);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
