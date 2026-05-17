import { IngestService } from '../../src/services/ingest.service';
import { OllamaService } from '../../src/services/ollama.service';
import { QdrantService } from '../../src/services/qdrant.service';
import fs from 'fs';

jest.mock('../../src/services/ollama.service');
jest.mock('../../src/services/qdrant.service');
jest.mock('fs');

const MockOllama = OllamaService as jest.MockedClass<typeof OllamaService>;
const MockQdrant = QdrantService as jest.MockedClass<typeof QdrantService>;

describe('IngestService', () => {
  let service: IngestService;
  let mockOllama: jest.Mocked<OllamaService>;
  let mockQdrant: jest.Mocked<QdrantService>;

  beforeEach(() => {
    mockOllama = new MockOllama() as jest.Mocked<OllamaService>;
    mockQdrant = new MockQdrant() as jest.Mocked<QdrantService>;
    service = new IngestService(mockOllama, mockQdrant);
  });

  it('uses config defaults when constructed without args', () => {
    const s = new IngestService();
    expect(s).toBeDefined();
  });

  describe('chunkText', () => {
    it('splits text into chunks respecting chunkSize', () => {
      // Each paragraph is ~80 chars; 20 paragraphs × ~80 chars = ~1600 chars > CHUNK_SIZE(500)
      const text = Array(20)
        .fill('This is a test paragraph with enough content to exceed the configured chunk size limit.')
        .join('\n\n');
      const chunks = service.chunkText(text, 'test.md');

      expect(chunks.length).toBeGreaterThan(1);
      chunks.forEach((c) => {
        expect(c.file).toBe('test.md');
        expect(c.text.length).toBeGreaterThan(0);
        expect(typeof c.id).toBe('string');
      });
    });

    it('assigns sequential chunkIndex values', () => {
      // Use enough content to force multiple chunks
      const text = Array(20)
        .fill('This is a test paragraph with enough content to exceed the configured chunk size limit.')
        .join('\n\n');
      const chunks = service.chunkText(text, 'file.md');

      chunks.forEach((c, i) => {
        expect(c.chunkIndex).toBe(i);
      });
    });

    it('returns a single chunk for short text', () => {
      const chunks = service.chunkText('Short text.', 'short.md');
      expect(chunks).toHaveLength(1);
      expect(chunks[0].text).toBe('Short text.');
    });
    it('returns empty array when given empty text', () => {
      const chunks = service.chunkText('', 'empty.md');
      expect(chunks).toHaveLength(0);
    });
  });

  describe('ingestPaths', () => {
    beforeEach(() => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });
      (fs.readFileSync as jest.Mock).mockReturnValue('# Hello\n\nThis is content for testing.');
      mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
      mockQdrant.ensureCollection.mockResolvedValue(undefined);
      mockQdrant.upsert.mockResolvedValue(undefined);
    });

    it('returns chunksIngested count', async () => {
      const result = await service.ingestPaths(['test.md']);
      expect(result.chunksIngested).toBeGreaterThan(0);
    });

    it('calls ensureCollection and upsert', async () => {
      await service.ingestPaths(['test.md']);
      expect(mockQdrant.ensureCollection).toHaveBeenCalledWith(3);
      expect(mockQdrant.upsert).toHaveBeenCalled();
    });

    it('returns 0 when no valid markdown files found', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      const result = await service.ingestPaths(['nonexistent.md']);
      expect(result.chunksIngested).toBe(0);
    });

    it('scans a directory and picks only .md files', async () => {
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => true });
      (fs.readdirSync as jest.Mock).mockReturnValue(['readme.md', 'image.png', 'guide.md', 'notes.txt']);
      (fs.readFileSync as jest.Mock).mockReturnValue('# Test\n\nContent.');

      const result = await service.ingestPaths(['/some/dir']);

      // Two .md files found; each yields at least 1 chunk
      expect(result.chunksIngested).toBeGreaterThan(0);
      // readFileSync called twice — once per .md file
      expect((fs.readFileSync as jest.Mock).mock.calls.length).toBe(2);
    });

    it('ignores non-.md files passed directly', async () => {
      const result = await service.ingestPaths(['image.png', 'notes.txt']);
      expect(result.chunksIngested).toBe(0);
    });
  });
});
