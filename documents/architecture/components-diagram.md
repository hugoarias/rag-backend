# Components Diagram

```mermaid
graph TB
    subgraph Client
        HTTP[HTTP Client / curl]
    end

    subgraph "Express API (Docker)"
        direction TB
        AppTS[app.ts\nMiddleware + Routes]

        subgraph Routes
            IR[POST /ingest]
            QR[POST /query]
        end

        subgraph Controllers
            IC[IngestController]
            QC[QueryController]
        end

        subgraph Services
            IS[IngestService\nchunk + orchestrate]
            RS[RagService\nretrieve + generate]
            OS[OllamaService\nembed + generate]
            QS[QdrantService\nupsert + search]
        end

        EH[ErrorHandler Middleware]
    end

    subgraph "Infrastructure (Docker)"
        QD[(Qdrant\nVector DB)]
        OL[Ollama\nLocal LLM + Embeddings]
    end

    HTTP -->|POST /ingest| IR
    HTTP -->|POST /query| QR
    IR --> IC --> IS
    QR --> QC --> RS
    IS --> OS
    IS --> QS
    RS --> OS
    RS --> QS
    OS -->|HTTP| OL
    QS -->|HTTP| QD
    AppTS -.->|registers| EH
```
