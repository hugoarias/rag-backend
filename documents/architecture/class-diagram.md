# Class Diagram

```mermaid
classDiagram
    class OllamaService {
        -baseUrl: string
        +embed(text: string) Promise~number[]~
        +generate(prompt: string) Promise~string~
    }

    class QdrantService {
        -baseUrl: string
        -collection: string
        +ensureCollection(vectorSize: number) Promise~void~
        +upsert(chunks: ChunkWithVector[]) Promise~void~
        +search(vector: number[], topK: number) Promise~SearchResult[]~
    }

    class IngestService {
        -ollamaService: OllamaService
        -qdrantService: QdrantService
        +ingestPaths(paths: string[]) Promise~IngestResult~
        +chunkText(text: string, file: string) Chunk[]
        -resolveMarkdownFiles(paths: string[]) string[]
    }

    class RagService {
        -ollamaService: OllamaService
        -qdrantService: QdrantService
        +query(question: string) Promise~QueryResult~
    }

    class AppError {
        +statusCode: number
        +message: string
    }

    class Chunk {
        <<interface>>
        +id: string
        +text: string
        +file: string
        +chunkIndex: number
    }

    class ChunkWithVector {
        <<interface>>
        +id: string
        +text: string
        +file: string
        +chunkIndex: number
        +vector: number[]
    }

    class SearchResult {
        <<interface>>
        +chunk: Chunk
        +score: number
    }

    class QueryResult {
        <<interface>>
        +answer: string
        +sources: Array~object~
    }

    class IngestResult {
        <<interface>>
        +chunksIngested: number
    }

    IngestService --> OllamaService : uses
    IngestService --> QdrantService : uses
    RagService --> OllamaService : uses
    RagService --> QdrantService : uses
    IngestService ..> Chunk : creates
    IngestService ..> ChunkWithVector : creates
    QdrantService ..> SearchResult : returns
    RagService ..> QueryResult : returns
    IngestService ..> IngestResult : returns
    ChunkWithVector --|> Chunk : extends
```
