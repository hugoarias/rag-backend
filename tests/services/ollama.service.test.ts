import { OllamaService } from '../../src/services/ollama.service';
import { EventEmitter } from 'events';

jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

function makeStream(lines: string[]): EventEmitter {
  const emitter = new EventEmitter();
  setImmediate(() => {
    for (const line of lines) {
      emitter.emit('data', Buffer.from(line + '\n'));
    }
    emitter.emit('end');
  });
  return emitter;
}

describe('OllamaService', () => {
  let service: OllamaService;

  beforeEach(() => {
    service = new OllamaService('http://localhost:11434');
  });

  it('uses config defaults when constructed without args', () => {
    const s = new OllamaService();
    expect(s).toBeDefined();
  });

  describe('embed', () => {
    it('returns an embedding vector', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { embedding: [0.1, 0.2, 0.3] } });

      const result = await service.embed('hello world');

      expect(result).toEqual([0.1, 0.2, 0.3]);
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'http://localhost:11434/api/embeddings',
        expect.objectContaining({ prompt: 'hello world' }),
      );
    });

    it('propagates errors from the Ollama API', async () => {
      mockedAxios.post.mockRejectedValueOnce(new Error('connection refused'));

      await expect(service.embed('hello')).rejects.toThrow('connection refused');
    });
  });

  describe('generate', () => {
    it('returns the generated text', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { response: 'The answer is 42.' } });

      const result = await service.generate('What is the answer?');

      expect(result).toBe('The answer is 42.');
    });

    it('sends stream: false', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { response: 'ok' } });

      await service.generate('test');

      expect(mockedAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ stream: false }),
      );
    });
  });

  describe('generateStream', () => {
    it('calls onChunk for each token', async () => {
      const stream = makeStream([
        JSON.stringify({ response: 'Hello', done: false }),
        JSON.stringify({ response: ' world', done: false }),
        JSON.stringify({ response: '', done: true }),
      ]);
      mockedAxios.post.mockResolvedValueOnce({ data: stream });

      const tokens: string[] = [];
      await service.generateStream('test prompt', (t) => tokens.push(t));

      expect(tokens).toEqual(['Hello', ' world']);
    });

    it('sends stream: true to the Ollama API', async () => {
      const stream = makeStream([JSON.stringify({ response: 'ok', done: true })]);
      mockedAxios.post.mockResolvedValueOnce({ data: stream });

      await service.generateStream('prompt', () => {});

      expect(mockedAxios.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ stream: true }),
        expect.objectContaining({ responseType: 'stream' }),
      );
    });

    it('skips empty lines in stream data', async () => {
      const stream = makeStream([
        '',
        JSON.stringify({ response: 'Token', done: false }),
        '',
        JSON.stringify({ response: '', done: true }),
      ]);
      mockedAxios.post.mockResolvedValueOnce({ data: stream });

      const tokens: string[] = [];
      await service.generateStream('prompt', (t) => tokens.push(t));

      expect(tokens).toEqual(['Token']);
    });

    it('skips malformed JSON lines without throwing', async () => {
      const stream = makeStream([
        'not-json',
        JSON.stringify({ response: 'good', done: true }),
      ]);
      mockedAxios.post.mockResolvedValueOnce({ data: stream });

      const tokens: string[] = [];
      await expect(service.generateStream('p', (t) => tokens.push(t))).resolves.toBeUndefined();
      expect(tokens).toEqual(['good']);
    });
  });
});
