# Dev Conventions Skill

Use this skill whenever you are adding a new feature to this codebase. It encodes the exact patterns every new file must follow.

---

## Adding a New Service

Services live in `src/services/`. They contain all business logic — no Express types (`Request`, `Response`) ever appear here.

**Template:**

```typescript
// src/services/my-feature.service.ts
import { config } from '../config';
import { AppError } from '../types';
import { OllamaService } from './ollama.service';   // inject if needed
import { QdrantService } from './qdrant.service';   // inject if needed

export class MyFeatureService {
  constructor(
    private readonly ollamaService: OllamaService = new OllamaService(),
    private readonly qdrantService: QdrantService = new QdrantService(),
  ) {}

  async doSomething(input: string): Promise<string> {
    if (!input) throw new AppError(400, 'input is required');
    // ... logic using config.xxx
    return result;
  }
}
```

**Rules:**
- Always inject dependencies via constructor (enables mocking in tests)
- Use `config.*` for all env-derived values — never `process.env`
- Use `randomUUID()` from `import { randomUUID } from 'crypto'` for IDs
- Use named exports only — no `export default`

---

## Adding a New Route + Controller

### 1. Create the controller (`src/controllers/my-feature.controller.ts`)

```typescript
import type { Request, Response, NextFunction } from 'express';
import { MyFeatureService } from '../services/my-feature.service';
import { AppError } from '../types';

const myFeatureService = new MyFeatureService();

export async function myFeatureController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { param } = req.body as { param: string };
    if (!param) throw new AppError(400, '`param` is required');

    const result = await myFeatureService.doSomething(param);
    res.status(200).json(result);
  } catch (err) {
    next(err);   // always forward errors — never catch silently
  }
}
```

### 2. Create the route (`src/routes/my-feature.route.ts`)

```typescript
import { Router } from 'express';
import { myFeatureController } from '../controllers/my-feature.controller';

export const myFeatureRouter = Router();

myFeatureRouter.post('/', myFeatureController);
```

### 3. Mount in `src/app.ts`

```typescript
import { myFeatureRouter } from './routes/my-feature.route';
// ...
app.use('/my-feature', myFeatureRouter);
```

---

## Error Handling

Always use `AppError` for expected HTTP errors:

```typescript
import { AppError } from '../types';

throw new AppError(404, 'Resource not found');
throw new AppError(400, '`question` is required');
throw new AppError(422, 'Cannot process empty file');
```

The central `errorHandler` middleware (`src/middleware/errorHandler.ts`) maps `AppError` to `{ error: message }` with the correct status code. Unknown errors become 500.

---

## Adding Environment Variables

1. Add to `src/config/index.ts` using the typed helpers:

```typescript
myFeature: {
  someValue: optional('MY_FEATURE_VALUE', 'default'),
  someInt: optionalInt('MY_FEATURE_INT', 42),
  required: required('MY_FEATURE_REQUIRED'),   // throws on startup if missing
},
```

2. Add to `.env.example`:

```
MY_FEATURE_VALUE=default
MY_FEATURE_INT=42
MY_FEATURE_REQUIRED=   # describe what this is
```

---

## Writing Tests

Tests live in `tests/services/<name>.service.test.ts` and use Jest + ts-jest.

**Always mock `OllamaService` and `QdrantService`** — never make real HTTP calls.

```typescript
import { MyFeatureService } from '../../src/services/my-feature.service';
import { OllamaService } from '../../src/services/ollama.service';
import { QdrantService } from '../../src/services/qdrant.service';

jest.mock('../../src/services/ollama.service');
jest.mock('../../src/services/qdrant.service');

const MockOllama = OllamaService as jest.MockedClass<typeof OllamaService>;
const MockQdrant = QdrantService as jest.MockedClass<typeof QdrantService>;

describe('MyFeatureService', () => {
  let service: MyFeatureService;
  let mockOllama: jest.Mocked<OllamaService>;
  let mockQdrant: jest.Mocked<QdrantService>;

  beforeEach(() => {
    mockOllama = new MockOllama() as jest.Mocked<OllamaService>;
    mockQdrant = new MockQdrant() as jest.Mocked<QdrantService>;
    service = new MyFeatureService(mockOllama, mockQdrant);
  });

  it('does something', async () => {
    mockOllama.embed.mockResolvedValue([0.1, 0.2, 0.3]);
    const result = await service.doSomething('input');
    expect(result).toBe('expected');
  });

  it('throws AppError on invalid input', async () => {
    await expect(service.doSomething('')).rejects.toThrow('input is required');
  });
});
```

Run a single test file: `npm test -- --testPathPattern=my-feature`
