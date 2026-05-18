import { IngestService } from '../../src/services/ingest.service';
import { OllamaService } from '../../src/services/ollama.service';
import { QdrantService } from '../../src/services/qdrant.service';
import fs from 'fs';

jest.mock('../../src/services/ollama.service');
jest.mock('../../src/services/qdrant.service');
jest.mock('fs');

const MockOllama = OllamaService as jest.MockedClass<typeof OllamaService>;
const MockQdrant = QdrantService as jest.MockedClass<typeof QdrantService>;

function makeMulterFile(name: string, content: string): Express.Multer.File {
  return {
    originalname: name,
    buffer: Buffer.from(content),
    fieldname: 'files',
    encoding: '7bit',
    mimetype: 'text/markdown',
    size: content.length,
  } as Express.Multer.File;
}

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
    const uploadedAt = '2024-01-01T00:00:00.000Z';

    it('splits long text into multiple chunks', async () => {
      const text = Array(20)
        .fill('This is a test paragraph with enough content to exceed the configured chunk size limit.')
        .join('\n\n');
      const chunks = await service.chunkText(text, 'test.md', uploadedAt);

      expect(chunks.length).toBeGreaterThan(1);
      chunks.forEach((c) => {
        expect(c.file).toBe('test.md');
        expect(c.text.length).toBeGreaterThan(0);
        expect(typeof c.id).toBe('string');
        expect(c.uploadedAt).toBe(uploadedAt);
      });
    });

    it('assigns sequential chunkIndex values', async () => {
      const text = Array(20)
        .fill('This is a test paragraph with enough content to exceed the configured chunk size limit.')
        .join('\n\n');
      const chunks = await service.chunkText(text, 'file.md', uploadedAt);
      chunks.forEach((c, i) => {
        expect(c.chunkIndex).toBe(i);
      });
    });

    it('returns a single chunk for short text', async () => {
      const chunks = await service.chunkText('Short text.', 'short.md', uploadedAt);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].text).toBe('Short text.');
    });

    it('returns empty array when given empty text', async () => {
      const chunks = await service.chunkText('', 'empty.md', uploadedAt);
      expect(chunks).toHaveLength(0);
    });

    it('stores the basename of the file path', async () => {
      const chunks = await service.chunkText('Content.', '/tmp/rag-upload-xyz/guide.md', uploadedAt);
      expect(chunks[0].file).toBe('guide.md');
    });

    it('prepends heading hierarchy to chunk text', async () => {
      const text = `# Setup\n\n## Docker\n\nRun docker compose up.\n\n## Config\n\nSet env vars.`;
      const chunks = await service.chunkText(text, 'guide.md', uploadedAt);

      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].text).toContain('Setup > Docker');
      expect(chunks[0].text).toContain('Run docker compose up.');
    });

    it('splits a large section with RecursiveCharacterTextSplitter', async () => {
      const longSection = `# Reference\n\n` + 'word '.repeat(300);
      const chunks = await service.chunkText(longSection, 'ref.md', uploadedAt);

      expect(chunks.length).toBeGreaterThan(1);
      chunks.forEach((c) => expect(c.text).toContain('Reference'));
    });

    it('handles text with no headings', async () => {
      const text = 'Just some plain content without any headings.';
      const chunks = await service.chunkText(text, 'plain.md', uploadedAt);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].text).toBe('Just some plain content without any headings.');
    });

    it('builds full h1 > h2 > h3 heading hierarchy', async () => {
      const text = `# Guide\n\n## Setup\n\n### Docker\n\nRun docker compose up to start.`;
      const chunks = await service.chunkText(text, 'guide.md', uploadedAt);
      expect(chunks.some((c) => c.text.includes('Guide > Setup > Docker'))).toBe(true);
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
      mockQdrant.deleteByFile.mockResolvedValue(undefined);
    });

    it('returns chunksIngested count and filesProcessed', async () => {
      const result = await service.ingestPaths(['test.md']);
      expect(result.chunksIngested).toBeGreaterThan(0);
      expect(result.filesProcessed).toEqual(expect.arrayContaining([expect.stringContaining('test.md')]));
    });

    it('calls ensureCollection and upsert', async () => {
      await service.ingestPaths(['test.md']);
      expect(mockQdrant.ensureCollection).toHaveBeenCalledWith(3);
      expect(mockQdrant.upsert).toHaveBeenCalled();
    });

    it('calls deleteByFile before upsert for each unique file', async () => {
      await service.ingestPaths(['test.md']);
      expect(mockQdrant.deleteByFile).toHaveBeenCalledWith('test.md');
      const deleteOrder = mockQdrant.deleteByFile.mock.invocationCallOrder[0];
      const upsertOrder = mockQdrant.upsert.mock.invocationCallOrder[0];
      expect(deleteOrder).toBeLessThan(upsertOrder);
    });

    it('upserted chunks include uploadedAt', async () => {
      await service.ingestPaths(['test.md']);
      const [chunks] = mockQdrant.upsert.mock.calls[0];
      expect(chunks[0].uploadedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('returns 0 when no valid markdown files found', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      const result = await service.ingestPaths(['nonexistent.md']);
      expect(result.chunksIngested).toBe(0);
      expect(result.filesProcessed).toEqual([]);
    });

    it('scans a directory and picks only .md files', async () => {
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => true });
      (fs.readdirSync as jest.Mock).mockReturnValue(['readme.md', 'image.png', 'guide.md', 'notes.txt']);
      (fs.readFileSync as jest.Mock).mockReturnValue('# Test\n\nContent.');

      const result = await service.ingestPaths(['/some/dir']);

      expect(result.chunksIngested).toBeGreaterThan(0);
      expect((fs.readFileSync as jest.Mock).mock.calls.length).toBe(2);
    });

    it('ignores non-.md files passed directly', async () => {
      const result = await service.ingestPaths(['image.png', 'notes.txt']);
      expect(result.chunksIngested).toBe(0);
    });
  });

  describe('ingestFiles', () => {
    beforeEach(() => {
      (fs.mkdtempSync as jest.Mock).mockReturnValue('/tmp/rag-upload-abc');
      (fs.writeFileSync as jest.Mock).mockReturnValue(undefined);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });
      (fs.readFileSync as jest.Mock).mockReturnValue('# Uploaded\n\nContent here.');
      (fs.unlinkSync as jest.Mock).mockReturnValue(undefined);
      (fs.rmdirSync as jest.Mock).mockReturnValue(undefined);
      mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
      mockQdrant.ensureCollection.mockResolvedValue(undefined);
      mockQdrant.upsert.mockResolvedValue(undefined);
      mockQdrant.deleteByFile.mockResolvedValue(undefined);
    });

    it('returns empty result when no .md files are provided', async () => {
      const result = await service.ingestFiles([
        makeMulterFile('image.png', 'binary'),
        makeMulterFile('notes.txt', 'text'),
      ]);
      expect(result.filesProcessed).toEqual([]);
      expect(result.chunksIngested).toBe(0);
    });

    it('ingests .md files and returns filesProcessed', async () => {
      const result = await service.ingestFiles([
        makeMulterFile('doc.md', '# Doc\n\nContent.'),
        makeMulterFile('photo.png', 'binary'),
      ]);
      expect(result.filesProcessed).toEqual(['doc.md']);
      expect(result.chunksIngested).toBeGreaterThan(0);
    });

    it('writes each .md file buffer to temp dir', async () => {
      await service.ingestFiles([makeMulterFile('guide.md', '# Guide\n\nContent.')]);
      expect(fs.writeFileSync).toHaveBeenCalledWith(
        expect.stringContaining('guide.md'),
        expect.any(Buffer),
      );
    });

    it('cleans up temp files even when ingestion fails', async () => {
      mockOllama.embed.mockRejectedValueOnce(new Error('embed failed'));
      await expect(service.ingestFiles([makeMulterFile('doc.md', '# Doc\n\nContent.')])).rejects.toThrow('embed failed');
      expect(fs.unlinkSync).toHaveBeenCalled();
      expect(fs.rmdirSync).toHaveBeenCalled();
    });

    it('skips unlinkSync and rmdirSync when temp files were already removed', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      const result = await service.ingestFiles([makeMulterFile('doc.md', '# Doc\n\nContent.')]);
      expect(result.filesProcessed).toEqual(['doc.md']);
      expect(fs.unlinkSync).not.toHaveBeenCalled();
      expect(fs.rmdirSync).not.toHaveBeenCalled();
    });
  });
});
