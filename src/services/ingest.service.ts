import fs from 'fs';
import path from 'path';
import os from 'os';
import { randomUUID } from 'crypto';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { config } from '../config';
import type { Chunk, ChunkWithVector, IngestResult } from '../types';
import { OllamaService } from './ollama.service';
import { QdrantService } from './qdrant.service';

export class IngestService {
  constructor(
    private readonly ollamaService: OllamaService = new OllamaService(),
    private readonly qdrantService: QdrantService = new QdrantService(),
  ) {}

  async ingestFiles(files: Express.Multer.File[]): Promise<IngestResult> {
    const mdFiles = files.filter((f) => f.originalname.endsWith('.md'));
    if (mdFiles.length === 0) {
      return { filesProcessed: [], chunksIngested: 0 };
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-upload-'));
    const tempPaths: string[] = [];

    try {
      for (const file of mdFiles) {
        const tempPath = path.join(tempDir, file.originalname);
        fs.writeFileSync(tempPath, file.buffer);
        tempPaths.push(tempPath);
      }

      const result = await this.ingestPaths(tempPaths);
      return {
        filesProcessed: mdFiles.map((f) => f.originalname),
        chunksIngested: result.chunksIngested,
      };
    } finally {
      for (const p of tempPaths) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      if (fs.existsSync(tempDir)) fs.rmdirSync(tempDir);
    }
  }

  async ingestPaths(inputPaths: string[]): Promise<IngestResult> {
    const markdownFiles = this.resolveMarkdownFiles(inputPaths);
    const uploadedAt = new Date().toISOString();
    const chunks: Chunk[] = [];

    for (const file of markdownFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      const fileChunks = await this.chunkText(content, file, uploadedAt);
      chunks.push(...fileChunks);
    }

    if (chunks.length === 0) {
      return { filesProcessed: [], chunksIngested: 0 };
    }

    // Delete existing chunks for each file before re-ingesting
    const uniqueFiles = [...new Set(chunks.map((c) => c.file))];
    for (const filename of uniqueFiles) {
      await this.qdrantService.deleteByFile(filename);
    }

    const chunksWithVectors: ChunkWithVector[] = [];
    for (const chunk of chunks) {
      const vector = await this.ollamaService.embed(chunk.text);
      chunksWithVectors.push({ ...chunk, vector });
    }

    await this.qdrantService.ensureCollection(chunksWithVectors[0].vector.length);
    await this.qdrantService.upsert(chunksWithVectors);

    return { filesProcessed: markdownFiles, chunksIngested: chunks.length };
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

  async chunkText(text: string, file: string, uploadedAt: string): Promise<Chunk[]> {
    const { chunkSize, chunkOverlap } = config.ingest;
    const basename = path.basename(file);
    const splitter = new RecursiveCharacterTextSplitter({ chunkSize, chunkOverlap });

    // Parse heading hierarchy line-by-line (mirrors MarkdownHeaderTextSplitter logic)
    interface Section {
      headings: { h1?: string; h2?: string; h3?: string };
      lines: string[];
    }
    const sections: Section[] = [{ headings: {}, lines: [] }];
    let currentHeadings: { h1?: string; h2?: string; h3?: string } = {};

    for (const line of text.split('\n')) {
      const match = line.match(/^(#{1,3})\s+(.+)$/);
      if (match) {
        const level = match[1].length;
        const title = match[2].trim();
        if (level === 1) currentHeadings = { h1: title };
        else if (level === 2) currentHeadings = { ...currentHeadings, h2: title, h3: undefined };
        else currentHeadings = { ...currentHeadings, h3: title };
        sections.push({ headings: { ...currentHeadings }, lines: [] });
      } else {
        sections[sections.length - 1].lines.push(line);
      }
    }

    const chunks: Chunk[] = [];
    let chunkIndex = 0;

    for (const section of sections) {
      const sectionText = section.lines.join('\n').trim();
      if (!sectionText) continue;

      const headingPrefix = Object.values(section.headings).filter(Boolean).join(' > ');

      const subTexts = await splitter.splitText(sectionText);
      for (const sub of subTexts) {
        /* istanbul ignore next */
        if (!sub.trim()) continue;
        const chunkText = headingPrefix ? `${headingPrefix}\n\n${sub}` : sub;
        chunks.push({
          id: randomUUID(),
          text: chunkText,
          file: basename,
          chunkIndex: chunkIndex++,
          uploadedAt,
        });
      }
    }

    return chunks;
  }
}
