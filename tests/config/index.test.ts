import { required } from '../../src/config';

describe('required helper', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns the value when the env var is set', () => {
    process.env.MY_VAR = 'hello';
    expect(required('MY_VAR')).toBe('hello');
  });

  it('throws when the env var is missing', () => {
    delete process.env.MY_VAR;
    expect(() => required('MY_VAR')).toThrow('Missing required environment variable: MY_VAR');
  });
});

describe('config helpers (via environment variables)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('optionalInt', () => {
    it('returns the default value when env var is not set', async () => {
      delete process.env.PORT;
      const { config } = await import('../../src/config');
      expect(config.port).toBe(3000);
    });

    it('parses a valid integer env var', async () => {
      process.env.PORT = '8080';
      const { config } = await import('../../src/config');
      expect(config.port).toBe(8080);
    });

    it('throws when env var is not a valid integer', async () => {
      process.env.PORT = 'not-a-number';
      await expect(import('../../src/config')).rejects.toThrow(
        'Environment variable PORT must be an integer',
      );
    });
  });

  describe('optionalFloat', () => {
    it('returns the default value when env var is not set', async () => {
      delete process.env.SEARCH_SCORE_THRESHOLD;
      const { config } = await import('../../src/config');
      expect(config.rag.scoreThreshold).toBe(0.5);
    });

    it('parses a valid float env var', async () => {
      process.env.SEARCH_SCORE_THRESHOLD = '0.75';
      const { config } = await import('../../src/config');
      expect(config.rag.scoreThreshold).toBe(0.75);
    });

    it('throws when env var is not a valid number', async () => {
      process.env.SEARCH_SCORE_THRESHOLD = 'not-a-number';
      await expect(import('../../src/config')).rejects.toThrow(
        'Environment variable SEARCH_SCORE_THRESHOLD must be a number',
      );
    });
  });

  describe('optional', () => {
    it('uses the default value when env var is not set', async () => {
      delete process.env.QDRANT_URL;
      const { config } = await import('../../src/config');
      expect(config.qdrant.url).toBe('http://localhost:6333');
    });

    it('uses the env var when set', async () => {
      process.env.QDRANT_URL = 'http://my-qdrant:6333';
      const { config } = await import('../../src/config');
      expect(config.qdrant.url).toBe('http://my-qdrant:6333');
    });
  });
});
