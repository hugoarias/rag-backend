# RAG API

[![CI](https://github.com/hugoarias/rag-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/hugoarias/rag-backend/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/hugoarias/rag-backend/graph/badge.svg)](https://codecov.io/gh/hugoarias/rag-backend)

A **Retrieval-Augmented Generation (RAG)** REST API built with Express + TypeScript. Ingest Markdown documents into a local vector store and query them using natural language — all running locally with no external API calls.

**Stack:** Express · TypeScript · [Qdrant](https://qdrant.tech) · [Ollama](https://ollama.com)

---

## Architecture

| Document | Description |
|---|---|
| [Overview](documents/architecture/overview.md) | System components and service descriptions |
| [Flow Diagrams](documents/architecture/flow-diagram.md) | Sequence diagrams for ingest and query pipelines |
| [Components Diagram](documents/architecture/components-diagram.md) | High-level component relationships |
| [Class Diagram](documents/architecture/class-diagram.md) | Service classes and type interfaces |

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — runs Qdrant
- [Ollama](https://ollama.com/download) — runs LLM and embedding models locally
- [Node.js 20+](https://nodejs.org)

Pull the required models before starting:

```bash
ollama pull nomic-embed-text
ollama pull llama3
```

---

## Setup

### Option A — Local development

```bash
# 1. Clone and install dependencies
git clone <repo-url>
cd rag-api
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env if you need to change models, ports, or chunk settings

# 3. Start Qdrant
docker compose up qdrant -d

# 4. Start the API with hot-reload
npm run dev
```

The API will be available at `http://localhost:3000`.

### Option B — Full Docker (API + Qdrant)

```bash
cp .env.example .env
docker compose up --build
```

> **Note:** Ollama must be running on the host. The Docker API service connects to it via `host.docker.internal:11434`.

---

## API Usage

### Health check

```bash
curl http://localhost:3000/health
# { "status": "ok" }
```

### Ingest documents

Upload one or more Markdown (`.md`) files using `multipart/form-data`:

```bash
curl -X POST http://localhost:3000/ingest \
  -F "files=@./docs/guide.md" \
  -F "files=@./docs/faq.md"

# { "filesProcessed": ["guide.md", "faq.md"], "chunksIngested": 42 }
```

Non-`.md` files are ignored. At least one file must be provided (returns `400` otherwise).

### Query the knowledge base

```bash
curl -X POST http://localhost:3000/query \
  -H "Content-Type: application/json" \
  -d '{ "question": "How do I configure authentication?" }'

# {
#   "answer": "...",
#   "sources": [{ "file": "docs/guide.md", "chunk": "..." }]
# }
```

### Query with streaming (SSE)

Add `Accept: text/event-stream` to stream the answer token-by-token using [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events):

```bash
curl -N -X POST http://localhost:3000/query \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{ "question": "How do I configure authentication?" }'
```

The response is a stream of SSE events in this order:

```
event: token
data: To

event: token
data:  configure

event: token
data:  authentication...

event: sources
data: [{"file":"docs/guide.md","chunk":"..."}]

event: done
data: {}
```

- **`token`** — one event per LLM output token as it is generated
- **`sources`** — emitted after all tokens with the retrieved context chunks (JSON array)
- **`done`** — signals the stream has ended

---

## Development

```bash
npm run dev        # Start with hot-reload
npm run build      # Compile TypeScript → dist/
npm start          # Run compiled output

npm test           # Run all tests
npm test -- --testPathPattern=ingest   # Run a single test file
npm test -- --testNamePattern="embed"  # Run a single test by name

npm run lint       # ESLint
npm run lint:fix   # ESLint with auto-fix
```

---

## Configuration

All settings are loaded from `.env`. See [`.env.example`](.env.example) for all available options.

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | API server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `QDRANT_URL` | `http://localhost:6333` | Qdrant connection URL |
| `QDRANT_COLLECTION` | `rag_docs` | Qdrant collection name |
| `OLLAMA_URL` | `http://localhost:11434` | Ollama connection URL |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Model used for embeddings |
| `OLLAMA_LLM_MODEL` | `llama3` | Model used for answer generation |
| `TOP_K` | `5` | Number of chunks retrieved per query |
| `CHUNK_SIZE` | `500` | Max characters per chunk |
| `CHUNK_OVERLAP` | `100` | Overlap characters between chunks |
