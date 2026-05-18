import { RagService } from '../../src/services/rag.service';
import { OllamaService } from '../../src/services/ollama.service';
import { QdrantService } from '../../src/services/qdrant.service';

jest.mock('../../src/services/ollama.service');
jest.mock('../../src/services/qdrant.service');

const MockOllama = OllamaService as jest.MockedClass<typeof OllamaService>;
const MockQdrant = QdrantService as jest.MockedClass<typeof QdrantService>;

describe('RagService', () => {
  let service: RagService;
  let mockOllama: jest.Mocked<OllamaService>;
  let mockQdrant: jest.Mocked<QdrantService>;

  const mockSearchResults = [
    {
      chunk: { id: '1', text: 'The sky is blue.', file: 'facts.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' },
      score: 0.95,
    },
    {
      chunk: { id: '2', text: 'Water is wet.', file: 'facts.md', chunkIndex: 1, uploadedAt: '2024-01-01T00:00:00.000Z' },
      score: 0.88,
    },
  ];

  beforeEach(() => {
    mockOllama = new MockOllama() as jest.Mocked<OllamaService>;
    mockQdrant = new MockQdrant() as jest.Mocked<QdrantService>;
    service = new RagService(mockOllama, mockQdrant);

    mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
    mockQdrant.search.mockResolvedValue(mockSearchResults);
    mockOllama.generate.mockResolvedValue('The sky is blue.');
  });

  it('uses config defaults when constructed without args', () => {
    const s = new RagService();
    expect(s).toBeDefined();
  });

  it('embeds the question and searches Qdrant', async () => {
    await service.query('What color is the sky?');

    expect(mockOllama.embed).toHaveBeenCalledWith('What color is the sky?');
    expect(mockQdrant.search).toHaveBeenCalledWith([0.1, 0.2, 0.3], expect.any(Number));
  });

  it('returns answer and sources', async () => {
    const result = await service.query('What color is the sky?');

    expect(result.answer).toBe('The sky is blue.');
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0]).toEqual({ file: 'facts.md', chunk: 'The sky is blue.' });
  });

  it('returns a fallback message when no results found', async () => {
    mockQdrant.search.mockResolvedValue([]);

    const result = await service.query('Unknown topic');

    expect(result.answer).toContain('No relevant information');
    expect(result.sources).toHaveLength(0);
    expect(mockOllama.generate).not.toHaveBeenCalled();
  });

  it('filters out results below the score threshold', async () => {
    mockQdrant.search.mockResolvedValue([
      { chunk: { id: '1', text: 'Irrelevant.', file: 'x.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' }, score: 0.1 },
      { chunk: { id: '2', text: 'Also irrelevant.', file: 'x.md', chunkIndex: 1, uploadedAt: '2024-01-01T00:00:00.000Z' }, score: 0.2 },
    ]);

    const result = await service.query('Hello');

    expect(result.answer).toContain('No relevant information');
    expect(result.sources).toHaveLength(0);
    expect(mockOllama.generate).not.toHaveBeenCalled();
  });

  it('includes context from all retrieved chunks in the prompt', async () => {
    await service.query('Tell me facts');

    const generateCall = mockOllama.generate.mock.calls[0][0];
    expect(generateCall).toContain('The sky is blue.');
    expect(generateCall).toContain('Water is wet.');
  });

  describe('queryStream', () => {
    beforeEach(() => {
      mockOllama.generateStream.mockImplementation(async (_prompt, onChunk) => {
        onChunk('The ');
        onChunk('sky ');
        onChunk('is blue.');
      });
    });

    it('streams tokens via onChunk callback', async () => {
      const tokens: string[] = [];
      await service.queryStream('What color is the sky?', (t) => tokens.push(t));

      expect(tokens).toEqual(['The ', 'sky ', 'is blue.']);
    });

    it('returns sources after streaming completes', async () => {
      const sources = await service.queryStream('What color is the sky?', () => {});

      expect(sources).toHaveLength(2);
      expect(sources[0]).toEqual({ file: 'facts.md', chunk: 'The sky is blue.' });
    });

    it('calls generateStream with a prompt containing the context', async () => {
      await service.queryStream('Question?', () => {});

      const [prompt] = mockOllama.generateStream.mock.calls[0];
      expect(prompt).toContain('The sky is blue.');
      expect(prompt).toContain('Water is wet.');
    });

    it('emits fallback token and returns empty sources when no results', async () => {
      mockQdrant.search.mockResolvedValue([]);
      const tokens: string[] = [];

      const sources = await service.queryStream('Unknown', (t) => tokens.push(t));

      expect(tokens[0]).toContain('No relevant information');
      expect(sources).toHaveLength(0);
      expect(mockOllama.generateStream).not.toHaveBeenCalled();
    });

    it('filters out stream results below the score threshold', async () => {
      mockQdrant.search.mockResolvedValue([
        { chunk: { id: '1', text: 'Irrelevant.', file: 'x.md', chunkIndex: 0, uploadedAt: '2024-01-01T00:00:00.000Z' }, score: 0.1 },
      ]);
      const tokens: string[] = [];

      const sources = await service.queryStream('Hello', (t) => tokens.push(t));

      expect(tokens[0]).toContain('No relevant information');
      expect(sources).toHaveLength(0);
      expect(mockOllama.generateStream).not.toHaveBeenCalled();
    });
  });
});
