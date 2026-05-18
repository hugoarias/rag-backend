import axios from 'axios';
import { config } from '../config';
import type { Chunk, ChunkWithVector, SearchResult } from '../types';

interface QdrantPoint {
  id: string;
  vector: number[];
  payload: {
    text: string;
    file: string;
    chunkIndex: number;
    uploadedAt: string;
  };
}

interface QdrantSearchHit {
  id: string;
  score: number;
  payload: {
    text: string;
    file: string;
    chunkIndex: number;
    uploadedAt: string;
  };
}

export class QdrantService {
  private readonly baseUrl: string;
  private readonly collection: string;

  constructor(
    baseUrl: string = config.qdrant.url,
    collection: string = config.qdrant.collection,
  ) {
    this.baseUrl = baseUrl;
    this.collection = collection;
  }

  async ensureCollection(vectorSize: number): Promise<void> {
    try {
      await axios.get(`${this.baseUrl}/collections/${this.collection}`);
    } catch {
      await axios.put(`${this.baseUrl}/collections/${this.collection}`, {
        vectors: {
          size: vectorSize,
          distance: 'Cosine',
        },
      });
    }
  }

  async upsert(chunks: ChunkWithVector[]): Promise<void> {
    const points: QdrantPoint[] = chunks.map((c) => ({
      id: c.id,
      vector: c.vector,
      payload: {
        text: c.text,
        file: c.file,
        chunkIndex: c.chunkIndex,
        uploadedAt: c.uploadedAt,
      },
    }));

    await axios.put(`${this.baseUrl}/collections/${this.collection}/points`, {
      points,
    });
  }

  async deleteByFile(filename: string): Promise<void> {
    try {
      await axios.post(`${this.baseUrl}/collections/${this.collection}/points/delete`, {
        filter: {
          must: [{ key: 'file', match: { value: filename } }],
        },
      });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        return;
      }
      throw err;
    }
  }

  async search(vector: number[], topK: number): Promise<SearchResult[]> {
    try {
      const response = await axios.post<{ result: QdrantSearchHit[] }>(
        `${this.baseUrl}/collections/${this.collection}/points/search`,
        {
          vector,
          limit: topK,
          with_payload: true,
        },
      );

      return response.data.result.map((hit) => ({
        chunk: {
          id: hit.id,
          text: hit.payload.text,
          file: hit.payload.file,
          chunkIndex: hit.payload.chunkIndex,
          uploadedAt: hit.payload.uploadedAt,
        } as Chunk,
        score: hit.score,
      }));
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        return [];
      }
      throw err;
    }
  }
}
