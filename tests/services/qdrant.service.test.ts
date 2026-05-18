import { QdrantService } from '../../src/services/qdrant.service';
import type { ChunkWithVector } from '../../src/types';

jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

const mockChunks: ChunkWithVector[] = [
  { id: 'id-1', text: 'Hello world', file: 'doc.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z', vector: [0.1, 0.2, 0.3] },
  { id: 'id-2', text: 'Second chunk', file: 'doc.md', chunkIndex: 1, uploadedAt: '2024-01-01T00:00:00.000Z', vector: [0.4, 0.5, 0.6] },
];

describe('QdrantService', () => {
  let service: QdrantService;

  beforeEach(() => {
    service = new QdrantService('http://localhost:6333', 'test_collection');
  });

  it('uses config defaults when constructed without args', () => {
    const s = new QdrantService();
    expect(s).toBeDefined();
  });

  describe('ensureCollection', () => {
    it('does nothing when the collection already exists', async () => {
      mockedAxios.get.mockResolvedValueOnce({ data: {} });

      await service.ensureCollection(3);

      expect(mockedAxios.get).toHaveBeenCalledWith(
        'http://localhost:6333/collections/test_collection',
      );
      expect(mockedAxios.put).not.toHaveBeenCalled();
    });

    it('creates the collection when GET throws (collection does not exist)', async () => {
      mockedAxios.get.mockRejectedValueOnce(new Error('Not Found'));
      mockedAxios.put.mockResolvedValueOnce({ data: {} });

      await service.ensureCollection(768);

      expect(mockedAxios.put).toHaveBeenCalledWith(
        'http://localhost:6333/collections/test_collection',
        { vectors: { size: 768, distance: 'Cosine' } },
      );
    });
  });

  describe('upsert', () => {
    it('maps chunks to Qdrant points and calls PUT', async () => {
      mockedAxios.put.mockResolvedValueOnce({ data: {} });

      await service.upsert(mockChunks);

      expect(mockedAxios.put).toHaveBeenCalledWith(
        'http://localhost:6333/collections/test_collection/points',
        {
          points: [
            { id: 'id-1', vector: [0.1, 0.2, 0.3], payload: { text: 'Hello world', file: 'doc.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' } },
            { id: 'id-2', vector: [0.4, 0.5, 0.6], payload: { text: 'Second chunk', file: 'doc.md', chunkIndex: 1, uploadedAt: '2024-01-01T00:00:00.000Z' } },
          ],
        },
      );
    });

    it('propagates errors from Qdrant', async () => {
      mockedAxios.put.mockRejectedValueOnce(new Error('Qdrant unavailable'));

      await expect(service.upsert(mockChunks)).rejects.toThrow('Qdrant unavailable');
    });
  });

  describe('search', () => {
    it('returns mapped SearchResult array', async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: {
          result: [
            { id: 'id-1', score: 0.95, payload: { text: 'Hello world', file: 'doc.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' } },
            { id: 'id-2', score: 0.82, payload: { text: 'Second chunk', file: 'doc.md', chunkIndex: 1, uploadedAt: '2024-01-01T00:00:00.000Z' } },
          ],
        },
      });

      const results = await service.search([0.1, 0.2, 0.3], 5);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({
        chunk: { id: 'id-1', text: 'Hello world', file: 'doc.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' },
        score: 0.95,
      });
      expect(results[1].score).toBe(0.82);
    });

    it('calls POST with vector, limit and with_payload', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { result: [] } });

      await service.search([0.1, 0.2], 3);

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:6333/collections/test_collection/points/search',
        { vector: [0.1, 0.2], limit: 3, with_payload: true },
      );
    });

    it('returns empty array when no results', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { result: [] } });

      const results = await service.search([0.1], 5);

      expect(results).toEqual([]);
    });

    it('propagates errors from Qdrant', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('search failed'));

      await expect(service.search([0.1], 5)).rejects.toThrow('search failed');
    });

    it('returns empty array when collection does not exist (404)', async () => {
      const axiosError = Object.assign(new Error('Not Found'), {
        isAxiosError: true,
        response: { status: 404 },
      });
      mockedAxios.post.mockRejectedValueOnce(axiosError);
      mockedAxios.isAxiosError.mockReturnValueOnce(true);

      const results = await service.search([0.1], 5);

      expect(results).toEqual([]);
    });
  });

  describe('deleteByFile', () => {
    it('calls DELETE with the correct file filter', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: {} });

      await service.deleteByFile('guide.md');

      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:6333/collections/test_collection/points/delete',
        {
          filter: {
            must: [{ key: 'file', match: { value: 'guide.md' } }],
          },
        },
      );
    });

    it('swallows 404 when collection does not exist', async () => {
      const axiosError = Object.assign(new Error('Not Found'), {
        isAxiosError: true,
        response: { status: 404 },
      });
      mockedAxios.post.mockRejectedValueOnce(axiosError);
      mockedAxios.isAxiosError.mockReturnValueOnce(true);

      await expect(service.deleteByFile('guide.md')).resolves.toBeUndefined();
    });

    it('rethrows non-404 errors', async () => {
      const axiosError = Object.assign(new Error('Server error'), {
        isAxiosError: true,
        response: { status: 500 },
      });
      mockedAxios.post.mockRejectedValueOnce(axiosError);
      mockedAxios.isAxiosError.mockReturnValueOnce(true);

      await expect(service.deleteByFile('guide.md')).rejects.toThrow('Server error');
    });
  });
});
