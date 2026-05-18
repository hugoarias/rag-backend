import type { Request, Response, NextFunction } from 'express';
import { ingestController } from '../../src/controllers/ingest.controller';
import { IngestService } from '../../src/services/ingest.service';

jest.mock('../../src/services/ingest.service');
const MockIngestService = IngestService as jest.MockedClass<typeof IngestService>;

function mockRes(): jest.Mocked<Response> {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  } as unknown as jest.Mocked<Response>;
}

function makeFile(name: string): Express.Multer.File {
  return { originalname: name, buffer: Buffer.from('content') } as Express.Multer.File;
}

describe('ingestController', () => {
  let mockIngest: jest.Mocked<IngestService>;
  const next = jest.fn() as unknown as NextFunction;

  beforeAll(() => {
    mockIngest = MockIngestService.mock.instances[0] as jest.Mocked<IngestService>;
  });

  it('returns 400 when no files are uploaded', async () => {
    const res = mockRes();
    const req = { files: [] } as unknown as Request;
    await ingestController(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('returns 400 when files field is missing', async () => {
    const res = mockRes();
    const req = { files: undefined } as unknown as Request;
    await ingestController(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });

  it('calls ingestFiles and returns result', async () => {
    const res = mockRes();
    mockIngest.ingestFiles.mockResolvedValueOnce({ filesProcessed: ['doc.md'], chunksIngested: 3 });
    const req = { files: [makeFile('doc.md')] } as unknown as Request;
    await ingestController(req, res, next);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ filesProcessed: ['doc.md'], chunksIngested: 3 });
  });

  it('calls next on service error', async () => {
    const res = mockRes();
    mockIngest.ingestFiles.mockRejectedValueOnce(new Error('disk error'));
    const req = { files: [makeFile('doc.md')] } as unknown as Request;
    await ingestController(req, res, next);
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});
