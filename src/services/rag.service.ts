import { config } from '../config';
import type { QueryResult, QuerySource } from '../types';
import { OllamaService } from './ollama.service';
import { QdrantService } from './qdrant.service';

export class RagService {
  constructor(
    private readonly ollamaService: OllamaService = new OllamaService(),
    private readonly qdrantService: QdrantService = new QdrantService(),
  ) {}

  async query(question: string): Promise<QueryResult> {
    const questionVector = await this.ollamaService.embed(question);
    const rawResults = await this.qdrantService.search(questionVector, config.rag.topK);
    const results = rawResults.filter((r) => r.score >= config.rag.scoreThreshold);

    if (results.length === 0) {
      return {
        answer: 'No relevant information found in the knowledge base.',
        sources: [],
      };
    }

    const contextBlocks = results
      .map((r, i) => `[${i + 1}] (from ${r.chunk.file}):\n${r.chunk.text}`)
      .join('\n\n');

    const prompt = `You are a helpful assistant. Use the following context to answer the question.
If the answer is not in the context, say you don't know the answer.

Context:
${contextBlocks}

Question: ${question}

Answer:`;

    const answer = await this.ollamaService.generate(prompt);

    return {
      answer: answer.trim(),
      sources: results.map((r) => ({
        file: r.chunk.file,
        chunk: r.chunk.text,
      })),
    };
  }

  async queryStream(
    question: string,
    onChunk: (token: string) => void,
  ): Promise<QuerySource[]> {
    const questionVector = await this.ollamaService.embed(question);
    const rawResults = await this.qdrantService.search(questionVector, config.rag.topK);
    const results = rawResults.filter((r) => r.score >= config.rag.scoreThreshold);

    if (results.length === 0) {
      onChunk('No relevant information found in the knowledge base.');
      return [];
    }

    const contextBlocks = results
      .map((r, i) => `[${i + 1}] (from ${r.chunk.file}):\n${r.chunk.text}`)
      .join('\n\n');

    const prompt = `You are a helpful assistant. Use the following context to answer the question.
If the answer is not in the context, say you don't know the answer.

Context:
${contextBlocks}

Question: ${question}

Answer:`;

    await this.ollamaService.generateStream(prompt, onChunk);

    return results.map((r) => ({
      file: r.chunk.file,
      chunk: r.chunk.text,
    }));
  }
}
