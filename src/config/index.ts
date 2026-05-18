import dotenv from 'dotenv';

dotenv.config();

export function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

function optionalInt(key: string, defaultValue: number): number {
  const raw = process.env[key];
  if (!raw) return defaultValue;
  const parsed = parseInt(raw, 10);
  if (isNaN(parsed)) throw new Error(`Environment variable ${key} must be an integer`);
  return parsed;
}

function optionalFloat(key: string, defaultValue: number): number {
  const raw = process.env[key];
  if (!raw) return defaultValue;
  const parsed = parseFloat(raw);
  if (isNaN(parsed)) throw new Error(`Environment variable ${key} must be a number`);
  return parsed;
}

export const config = {
  port: optionalInt('PORT', 3000),

  qdrant: {
    url: optional('QDRANT_URL', 'http://localhost:6333'),
    collection: optional('QDRANT_COLLECTION', 'rag_docs'),
  },

  ollama: {
    url: optional('OLLAMA_URL', 'http://localhost:11434'),
    embedModel: optional('OLLAMA_EMBED_MODEL', 'nomic-embed-text'),
    llmModel: optional('OLLAMA_LLM_MODEL', 'llama3'),
  },

  ingest: {
    docsDir: optional('DOCS_DIR', './docs'),
    chunkSize: optionalInt('CHUNK_SIZE', 500),
    chunkOverlap: optionalInt('CHUNK_OVERLAP', 100),
  },

  rag: {
    topK: optionalInt('TOP_K', 5),
    scoreThreshold: optionalFloat('SEARCH_SCORE_THRESHOLD', 0.5),
  },

  cors: {
    origin: optional('CORS_ORIGIN', 'http://localhost:5173'),
  },
} as const;
