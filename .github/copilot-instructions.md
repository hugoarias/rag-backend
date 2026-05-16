# Copilot Instructions

## Project

Express REST API written in **TypeScript** implementing a RAG (Retrieval-Augmented Generation) pipeline. Embeddings and LLM generation run locally via **Ollama**. Vectors are stored in **Qdrant** (Docker).

## Commands

```bash
npm run dev        # Start dev server with hot-reload (ts-node-dev)
npm run build      # Compile TypeScript → dist/
npm start          # Run compiled output from dist/

npm test           # Run all Jest tests
npm test -- --testPathPattern=<file>   # Run a single test file
npm test -- --testNamePattern="<name>" # Run a single test by name

npm run lint       # ESLint
npm run lint:fix   # ESLint with auto-fix
```

## Architecture

```
src/
  app.ts           # Express app setup (middleware, route mounting) — no server.listen()
  server.ts        # Entry point: creates HTTP server and calls app.listen()
  config/
    index.ts       # All env vars typed & exported — never use process.env directly elsewhere
  routes/          # ingest.route.ts, query.route.ts — each exports a named Router
  controllers/     # ingest.controller.ts, query.controller.ts — HTTP only, delegate to services
  services/
    ollama.service.ts   # Ollama HTTP API: embed(text), generate(prompt), generateStream(prompt, onChunk)
    qdrant.service.ts   # Qdrant: ensureCollection(), upsert(), search()
    ingest.service.ts   # Read files → chunk → embed → upsert to Qdrant
    rag.service.ts      # query() → JSON answer; queryStream(question, onChunk) → SSE tokens + sources
  middleware/
    errorHandler.ts     # Central error → HTTP response mapping (registered last in app.ts)
  types/
    index.ts       # Chunk, ChunkWithVector, SearchResult, QueryResult, QuerySource, IngestResult, AppError
tests/             # Jest tests mirroring src/services/ — named <module>.test.ts
documents/
  architecture/    # overview.md, flow-diagram.md, components-diagram.md, class-diagram.md
.github/
  copilot-instructions.md
  agents/          # Agent definition files — each describes a feature-building agent
  skills/          # Skill files — reusable knowledge for agents working in this codebase
dist/              # Compiled output (git-ignored)
```

**RAG data flow:**
1. `POST /ingest` → `IngestService` reads files, chunks text, embeds via `OllamaService`, stores in `QdrantService`
2. `POST /query` (JSON) → `RagService.query()` embeds question, retrieves top-k chunks, generates answer
3. `POST /query` (SSE, `Accept: text/event-stream`) → `RagService.queryStream()` streams tokens; controller emits `sources` → `token`×N → `done` events

**SSE event sequence:**
```
event: sources   → JSON array of { file, chunk }
event: token     → one per LLM output token
event: done      → {}
```

## Conventions

- **Environment variables** are loaded in `src/config/index.ts` and typed; never access `process.env` directly outside config.
- **Error handling**: throw `AppError(statusCode, message)` from services; `errorHandler.ts` maps it to HTTP responses. Forward all errors with `next(err)`.
- **Route mounting**: routes are imported and mounted in `app.ts`; individual route files do not call `express()`.
- **No default exports** from route, controller, or service files — use named exports.
- **Tests**: Jest + ts-jest. Tests use `jest.mock()` to mock `OllamaService` and `QdrantService` — never hit real Ollama/Qdrant in unit tests. Config uses `tsconfig.test.json`.
- **IDs**: use `randomUUID()` from Node's built-in `crypto` module (not the `uuid` npm package).
- **Infrastructure**: `docker-compose.yml` runs both Qdrant and the API. Ollama runs on the host and is accessed via `host.docker.internal:11434` from within Docker.
- **Streaming**: `OllamaService.generateStream` uses axios `responseType: 'stream'` and parses Ollama's NDJSON line-by-line. `RagService.queryStream` returns sources after the stream completes.

## Agents & Skills

See `.github/agents/` for feature-building agent definitions and `.github/skills/` for reusable coding conventions. Load the relevant skill before implementing a feature.

