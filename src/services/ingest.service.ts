import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { config } from '../config';
import type { Chunk, ChunkWithVector, IngestResult } from '../types';
import { OllamaService } from './ollama.service';
import { QdrantService } from './qdrant.service';

export class IngestService {
  constructor(
    private readonly ollamaService: OllamaService = new OllamaService(),
    private readonly qdrantService: QdrantService = new QdrantService(),
  ) {}

  async ingestPaths(inputPaths: string[]): Promise<IngestResult> {
    const markdownFiles = this.resolveMarkdownFiles(inputPaths);
    const chunks: Chunk[] = [];

    for (const file of markdownFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      const fileChunks = this.chunkText(content, file);
      chunks.push(...fileChunks);
    }

    if (chunks.length === 0) {
      return { chunksIngested: 0 };
    }

    const chunksWithVectors: ChunkWithVector[] = [];
    for (const chunk of chunks) {
      const vector = await this.ollamaService.embed(chunk.text);
      chunksWithVectors.push({ ...chunk, vector });
    }

    await this.qdrantService.ensureCollection(chunksWithVectors[0].vector.length);
    await this.qdrantService.upsert(chunksWithVectors);

    return { chunksIngested: chunks.length };
  }

  private resolveMarkdownFiles(inputPaths: string[]): string[] {
    const files: string[] = [];
    for (const p of inputPaths) {
      const resolved = path.resolve(p);
      if (!fs.existsSync(resolved)) continue;
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        const entries = fs.readdirSync(resolved);
        for (const entry of entries) {
          if (entry.endsWith('.md')) {
            files.push(path.join(resolved, entry));
          }
        }
      } else if (resolved.endsWith('.md')) {
        files.push(resolved);
      }
    }
    return files;
  }

  chunkText(text: string, file: string): Chunk[] {
    const { chunkSize, chunkOverlap } = config.ingest;
    const chunks: Chunk[] = [];

    // Split on double newlines first to respect paragraph boundaries
    const paragraphs = text.split(/\n\n+/).filter((p) => p.trim().length > 0);
    let buffer = '';
    let chunkIndex = 0;

    for (const paragraph of paragraphs) {
      if (buffer.length + paragraph.length > chunkSize && buffer.length > 0) {
        chunks.push({
          id: randomUUID(),
          text: buffer.trim(),
          file,
          chunkIndex: chunkIndex++,
        });
        // Keep overlap from end of buffer
        buffer = buffer.slice(Math.max(0, buffer.length - chunkOverlap)) + '\n\n' + paragraph;
      } else {
        buffer = buffer ? buffer + '\n\n' + paragraph : paragraph;
      }
    }

    if (buffer.trim()) {
      chunks.push({
        id: randomUUID(),
        text: buffer.trim(),
        file,
        chunkIndex: chunkIndex,
      });
    }

    return chunks;
  }
}
