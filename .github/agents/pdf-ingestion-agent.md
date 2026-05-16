# PDF Ingestion Agent

## Purpose

Implement support for ingesting **PDF files** into the RAG knowledge base alongside existing Markdown support.

## Prerequisites

Read these skills before starting:
- `.github/skills/dev-conventions.md`
- `.github/skills/add-data-source.md`

## What to Build

Add the ability for `POST /ingest` to accept `.pdf` file paths (and directories containing `.pdf` files). PDF text is extracted, chunked, embedded, and stored in Qdrant exactly like Markdown content.

---

## Implementation Steps

### 1. Install dependency

```bash
npm install pdf-parse
npm install --save-dev @types/pdf-parse
```

### 2. Refactor `IngestService` (`src/services/ingest.service.ts`)

Following the extension pattern in `add-data-source.md`:

- Rename `resolveMarkdownFiles` → `resolveFiles`; extend `SUPPORTED` array to include `'.pdf'`
- Add `private async readFile(filePath: string): Promise<string>` that dispatches on extension:
  - `.md` → `fs.readFileSync(filePath, 'utf-8')`
  - `.pdf` → use `pdf-parse` to extract `.text`
- Update `ingestPaths` to use the async `readFile` method
- Keep `chunkText()` completely unchanged

### 3. Update types (`src/types/index.ts`)

No changes needed — `IngestRequest.paths` already accepts any path strings.

### 4. Write tests (`tests/services/ingest.service.test.ts`)

Add a `describe('PDF ingestion')` block:

```typescript
jest.mock('pdf-parse');
import pdfParse from 'pdf-parse';

it('extracts text from a PDF file and ingests chunks', async () => {
  (fs.existsSync as jest.Mock).mockReturnValue(true);
  (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });
  (pdfParse as jest.Mock).mockResolvedValue({ text: 'PDF content here for testing.' });
  mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
  mockQdrant.ensureCollection.mockResolvedValue(undefined);
  mockQdrant.upsert.mockResolvedValue(undefined);

  const result = await service.ingestPaths(['document.pdf']);
  expect(result.chunksIngested).toBeGreaterThan(0);
});

it('skips non-supported file extensions', async () => {
  (fs.existsSync as jest.Mock).mockReturnValue(true);
  (fs.statSync as jest.Mock).mockReturnValue({ isDirectory: () => false });

  const result = await service.ingestPaths(['image.png']);
  expect(result.chunksIngested).toBe(0);
});
```

### 5. Update `README.md`

Add to the **Ingest documents** section:

```markdown
PDF files are also supported:

```bash
curl -X POST http://localhost:3000/ingest \
  -H "Content-Type: application/json" \
  -d '{ "paths": ["./docs/manual.pdf", "./docs/"] }'
```

Directories are scanned recursively for `.md` and `.pdf` files.
```

---

## Acceptance Criteria

- [ ] `npm test` passes (all existing tests still green, new PDF tests pass)
- [ ] `POST /ingest` accepts `.pdf` paths without error
- [ ] `npm run build` succeeds
- [ ] README updated with PDF example
