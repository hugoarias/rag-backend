# Flow Diagrams

## Ingest Pipeline

```mermaid
sequenceDiagram
    participant Client
    participant IngestController
    participant IngestService
    participant OllamaService
    participant QdrantService

    Client->>IngestController: POST /ingest { paths: [...] }
    IngestController->>IngestService: ingestPaths(paths)
    IngestService->>IngestService: resolveMarkdownFiles(paths)
    loop For each .md file
        IngestService->>IngestService: readFileSync(file)
        IngestService->>IngestService: chunkText(content, file)
    end
    loop For each chunk
        IngestService->>OllamaService: embed(chunk.text)
        OllamaService-->>IngestService: number[]
    end
    IngestService->>QdrantService: ensureCollection(vectorSize)
    IngestService->>QdrantService: upsert(chunksWithVectors)
    QdrantService-->>IngestService: void
    IngestService-->>IngestController: { chunksIngested: N }
    IngestController-->>Client: 200 { chunksIngested: N }
```

---

## Query Pipeline

```mermaid
sequenceDiagram
    participant Client
    participant QueryController
    participant RagService
    participant OllamaService
    participant QdrantService

    Client->>QueryController: POST /query { question: "..." }
    QueryController->>RagService: query(question)
    RagService->>OllamaService: embed(question)
    OllamaService-->>RagService: number[]
    RagService->>QdrantService: search(vector, topK)
    QdrantService-->>RagService: SearchResult[]
    RagService->>RagService: buildPrompt(question, results)
    RagService->>OllamaService: generate(prompt)
    OllamaService-->>RagService: string
    RagService-->>QueryController: { answer, sources }
    QueryController-->>Client: 200 { answer, sources }
```
