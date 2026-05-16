export interface Chunk {
  id: string;
  text: string;
  file: string;
  chunkIndex: number;
}

export interface ChunkWithVector extends Chunk {
  vector: number[];
}

export interface SearchResult {
  chunk: Chunk;
  score: number;
}

export interface QueryResult {
  answer: string;
  sources: Array<{
    file: string;
    chunk: string;
  }>;
}

export type QuerySource = QueryResult['sources'][number];

export interface IngestResult {
  chunksIngested: number;
}

export interface IngestRequest {
  paths?: string[];
}

export interface QueryRequest {
  question: string;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
