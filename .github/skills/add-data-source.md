# Add Data Source Skill

Use this skill before implementing any new ingestion data source (PDF, URLs, databases, etc.). It explains the exact extension points in `IngestService`.

---

## How IngestService Works

`src/services/ingest.service.ts` has three responsibilities:

1. **Resolve inputs → raw text** (`resolveMarkdownFiles` + `fs.readFileSync`)
2. **Chunk text** (`chunkText`) — paragraph-aware, overlap-based splitting
3. **Embed + store** (calls `OllamaService.embed` + `QdrantService.upsert`)

Step 2 and 3 are **source-agnostic** — they just need `{ text: string, file: string }`. The only thing that changes per data source is **step 1**: how you get raw text from the input.

---

## Extension Pattern

### Step 1 — Rename and generalise the resolver

The current private method `resolveMarkdownFiles(inputPaths)` only handles `.md` files and file paths. When adding a new source type, refactor it into a **dispatcher** that routes each input to the right reader:

```typescript
private async resolveInputs(inputs: string[]): Promise<Array<{ text: string; source: string }>> {
  const results: Array<{ text: string; source: string }> = [];

  for (const input of inputs) {
    if (input.startsWith('http://') || input.startsWith('https://')) {
      // URL → delegate to URL reader
      const text = await this.readUrl(input);
      results.push({ text, source: input });
    } else {
      // File path → delegate to file reader
      const files = this.resolveFiles(input);
      for (const file of files) {
        const text = await this.readFile(file);
        results.push({ text, source: file });
      }
    }
  }

  return results;
}
```

### Step 2 — Add a reader method for your source type

Each reader must return `string` (raw plain text). The format doesn't matter — `chunkText()` handles the splitting.

```typescript
// Example: PDF reader
private async readPdf(filePath: string): Promise<string> {
  const pdfParse = await import('pdf-parse');
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse.default(buffer);
  return data.text;
}

// Example: URL reader
private async readUrl(url: string): Promise<string> {
  const { data } = await axios.get<string>(url);
  const $ = cheerio.load(data);
  $('script, style, nav, footer').remove();
  return $('body').text().replace(/\s+/g, ' ').trim();
}
```

### Step 3 — Wire it into `ingestPaths`

Replace the synchronous markdown-only loop with the async dispatcher:

```typescript
async ingestPaths(inputPaths: string[]): Promise<IngestResult> {
  const inputs = await this.resolveInputs(inputPaths);  // ← changed
  const chunks: Chunk[] = [];

  for (const { text, source } of inputs) {              // ← changed
    const fileChunks = this.chunkText(text, source);
    chunks.push(...fileChunks);
  }
  // ... rest unchanged
}
```

### Step 4 — Update the request type if new input shapes are needed

`src/types/index.ts` — `IngestRequest` currently accepts `paths?: string[]`. If your source needs a different field (e.g. `urls`), extend the type and update the controller:

```typescript
export interface IngestRequest {
  paths?: string[];
  urls?: string[];          // ← add new input types here
}
```

Then normalise in the controller before calling `ingestService.ingestPaths([...paths, ...urls])`.

---

## File-type Dispatch in `resolveFiles`

The current file resolver only picks `.md` files. When adding PDF support, extend the extension check:

```typescript
private resolveFiles(inputPath: string): string[] {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) return [];

  const stat = fs.statSync(resolved);
  const SUPPORTED = ['.md', '.pdf', '.txt'];   // ← add new extensions here

  if (stat.isDirectory()) {
    return fs.readdirSync(resolved)
      .filter((f) => SUPPORTED.some((ext) => f.endsWith(ext)))
      .map((f) => path.join(resolved, f));
  }

  return SUPPORTED.some((ext) => resolved.endsWith(ext)) ? [resolved] : [];
}
```

---

## Writing Tests for a New Reader

Always mock the external dependency (e.g., `pdf-parse`, `axios`, `cheerio`):

```typescript
jest.mock('pdf-parse');
// or
jest.mock('axios');

it('extracts text from a PDF', async () => {
  (pdfParse as jest.Mock).mockResolvedValue({ text: 'Hello from PDF' });
  const result = await service.ingestPaths(['test.pdf']);
  expect(result.chunksIngested).toBeGreaterThan(0);
});
```

Never test `chunkText()` again — it already has full coverage. Focus tests on the new reader method and the dispatch logic.

---

## Checklist for a New Data Source

- [ ] Add reader method (`readPdf`, `readUrl`, etc.)
- [ ] Update `resolveInputs` dispatcher
- [ ] Update `resolveFiles` SUPPORTED extensions (for file-type sources)
- [ ] Update `IngestRequest` type if new request fields needed
- [ ] Update `ingest.controller.ts` to pass new fields
- [ ] Install new npm dependency if needed (`npm install <package>` + `@types/<package>`)
- [ ] Add unit tests with mocked external dependency
- [ ] Update `.env.example` if new config is needed
- [ ] Update `README.md` ingest section with new examples
