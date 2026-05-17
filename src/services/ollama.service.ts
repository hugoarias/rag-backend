import axios from 'axios';
import { IncomingMessage } from 'http';
import { config } from '../config';

export class OllamaService {
  private readonly baseUrl: string;

  constructor(baseUrl: string = config.ollama.url) {
    this.baseUrl = baseUrl;
  }

  async embed(text: string): Promise<number[]> {
    const response = await axios.post<{ embedding: number[] }>(
      `${this.baseUrl}/api/embeddings`,
      {
        model: config.ollama.embedModel,
        prompt: text,
      },
    );
    return response.data.embedding;
  }

  async generate(prompt: string): Promise<string> {
    const response = await axios.post<{ response: string }>(
      `${this.baseUrl}/api/generate`,
      {
        model: config.ollama.llmModel,
        prompt,
        stream: false,
      },
    );
    return response.data.response;
  }

  async generateStream(prompt: string, onChunk: (token: string) => void): Promise<void> {
    const response = await axios.post<IncomingMessage>(
      `${this.baseUrl}/api/generate`,
      {
        model: config.ollama.llmModel,
        prompt,
        stream: true,
      },
      { responseType: 'stream' },
    );

    return new Promise((resolve, reject) => {
      let buffer = '';

      response.data.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() as string;

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line) as { response: string; done: boolean };
            if (parsed.response) onChunk(parsed.response);
            if (parsed.done) return;
          } catch {
            // skip malformed lines
          }
        }
      });

      response.data.on('end', resolve);
      response.data.on('error', reject);
    });
  }
}
