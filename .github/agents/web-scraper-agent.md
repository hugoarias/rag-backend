# Web Scraper Ingestion Agent

## Purpose

Implement support for ingesting **web pages** (URLs) into the RAG knowledge base. Users can pass HTTP/HTTPS URLs to `POST /ingest` alongside file paths.

## Prerequisites

Read these skills before starting:
- `.github/skills/dev-conventions.md`
- `.github/skills/add-data-source.md`

## What to Build

Extend `POST /ingest` to accept URLs in addition to file paths. When a URL is detected, fetch the page, strip HTML to plain text, chunk it, embed it, and store it in Qdrant.

---

## Implementation Steps

### 1. Install dependencies

```bash
npm install cheerio axios
npm install --save-dev @types/cheerio
```

> `axios` is already installed. `cheerio` provides jQuery-like HTML parsing on the server.

### 2. Extend `IngestRequest` type (`src/types/index.ts`)

```typescript
export interface IngestRequest {
  paths?: string[];
  urls?: string[];
}
```

### 3. Update the controller (`src/controllers/ingest.controller.ts`)

Merge `paths` and `urls` into a single array before calling `ingestService.ingestPaths`:

```typescript
const { paths = [], urls = [] } = req.body as IngestRequest;
const allInputs = [...paths, ...urls];

if (allInputs.length === 0) {
  allInputs.push(config.ingest.docsDir);
}

const result = await ingestService.ingestPaths(allInputs);
```

### 4. Refactor `IngestService` (`src/services/ingest.service.ts`)

Following the extension pattern in `add-data-source.md`:

- Add `private async resolveInputs(inputs: string[]): Promise<Array<{ text: string; source: string }>>` that:
  - Detects URLs (`startsWith('http://') || startsWith('https://')`) → calls `readUrl()`
  - Detects file paths → calls existing `resolveFiles()` + `readFile()`
- Add `private async readUrl(url: string): Promise<string>`:
  - Fetch with `axios.get<string>(url)`
  - Parse with `cheerio.load(html)`
  - Remove noise: `$('script, style, nav, footer, header').remove()`
  - Extract: `$('body').text().replace(/\s+/g, ' ').trim()`
  - Return plain text with the URL as the `source` identifier
- Update `ingestPaths` to use `resolveInputs` instead of the file-only resolver

### 5. Write tests (`tests/services/ingest.service.test.ts`)

Add a `describe('URL ingestion')` block. Mock `axios`:

```typescript
jest.mock('axios');
import axios from 'axios';
const mockedAxios = axios as jest.Mocked<typeof axios>;

it('fetches and ingests a URL', async () => {
  mockedAxios.get.mockResolvedValue({
    data: '<html><body><p>Hello from the web.</p></body></html>',
  });
  mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
  mockQdrant.ensureCollection.mockResolvedValue(undefined);
  mockQdrant.upsert.mockResolvedValue(undefined);

  const result = await service.ingestPaths(['https://example.com/docs']);
  expect(result.chunksIngested).toBeGreaterThan(0);
});

it('uses the URL as the source identifier in chunks', async () => {
  mockedAxios.get.mockResolvedValue({ data: '<body><p>Content</p></body>' });
  mockOllama.embed.mockResolvedValue([0.1]);
  mockQdrant.ensureCollection.mockResolvedValue(undefined);
  mockQdrant.upsert.mockResolvedValue(undefined);

  await service.ingestPaths(['https://example.com/page']);

  const upsertCall = mockQdrant.upsert.mock.calls[0][0];
  expect(upsertCall[0].file).toBe('https://example.com/page');
});
```

### 6. Update `README.md`

Add to the **Ingest documents** section:

```markdown
Web pages can be ingested directly via URL:

```bash
curl -X POST http://localhost:3000/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "paths": ["./docs/guide.md"],
    "urls": ["https://example.com/docs", "https://example.com/faq"]
  }'
```

File paths and URLs can be mixed in the same request.
```

---

## Acceptance Criteria

- [ ] `npm test` passes (all existing tests green, new URL tests pass)
- [ ] `POST /ingest` with `{ "urls": [...] }` works without error
- [ ] HTML noise (nav, scripts, etc.) is stripped before chunking
- [ ] URL is stored as the `file` source identifier in Qdrant metadata
- [ ] `npm run build` succeeds
- [ ] README updated with URL example
