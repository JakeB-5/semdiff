# Builder A: Core Engine Implementation Guide

**Role:** Build the analytical core — AST parsing, semantic diffing, and change categorization.

**Key deliverable:** Given two source code strings and a language, return a typed array of `SemanticChange` objects with accurate categories.

---

## Files to Create

| File | Purpose |
|------|---------|
| `src/parser/index.ts` | `Parser` class implementing `IParser` |
| `src/parser/node-extractor.ts` | Language-specific AST node extraction logic |
| `src/differ/index.ts` | `Differ` class implementing `IDiffer` |
| `src/categorizer/index.ts` | `Categorizer` class implementing `ICategorizer` |
| `tests/unit/parser.test.ts` | Unit tests for parser |
| `tests/unit/differ.test.ts` | Unit tests for differ |
| `tests/unit/categorizer.test.ts` | Unit tests for categorizer |
| `tests/fixtures/typescript/*.ts` | Test fixture files (before/after pairs) |
| `tests/fixtures/python/*.py` | Test fixture files (before/after pairs) |

---

## Module 1: Parser (`src/parser/index.ts`)

### Implementation

```typescript
import type { IParser, ASTNode, SupportedLanguage } from '../types.js';

export class Parser implements IParser {
  private treeSitter: any; // TreeSitter module
  private parsers: Map<SupportedLanguage, any>; // language → parser instance
  private initialized: boolean;

  async initialize(): Promise<void>;
  async parse(source: string, language: SupportedLanguage): Promise<ASTNode[]>;
  supportsLanguage(language: SupportedLanguage): boolean;
}
```

### `initialize()` Behavior

1. Import `web-tree-sitter` dynamically
2. Call `TreeSitter.init()` to initialize WASM runtime
3. For each supported language, load the WASM grammar:
   - Resolve grammar paths from `tree-sitter-wasms` package
   - Use `TreeSitter.Language.load(wasmPath)` to load each grammar
   - Create a parser instance per language with `parser.setLanguage(language)`
4. Store parsers in `this.parsers` map
5. Set `this.initialized = true`

**Finding WASM files:** The `tree-sitter-wasms` package exports WASM files. To locate them:
```typescript
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const wasmDir = require.resolve('tree-sitter-wasms/out/tree-sitter-typescript.wasm');
// Or use: path.join(path.dirname(require.resolve('tree-sitter-wasms/package.json')), 'out')
```

The grammar file names in `tree-sitter-wasms` are:
- `tree-sitter-typescript.wasm`
- `tree-sitter-javascript.wasm`
- `tree-sitter-python.wasm`

### `parse()` Behavior

1. Get the parser for the given language
2. Parse the source string into a Tree-sitter tree: `parser.parse(source)`
3. Walk the tree and extract semantically meaningful nodes using `NodeExtractor`
4. Return `ASTNode[]`

### Node Extractor (`src/parser/node-extractor.ts`)

This module walks a Tree-sitter CST and extracts simplified `ASTNode` objects.

**Exported function:**
```typescript
export function extractNodes(tree: any, language: SupportedLanguage): ASTNode[];
```

**TypeScript/JavaScript nodes to extract:**

| Tree-sitter Node Type | Maps To |
|----------------------|---------|
| `function_declaration` | function (name from `name` child) |
| `arrow_function` (when assigned) | function (name from parent variable_declarator) |
| `method_definition` | method (nested under class) |
| `class_declaration` | class (with methods as children) |
| `interface_declaration` | interface (with properties as children) |
| `type_alias_declaration` | type alias |
| `variable_declaration` / `lexical_declaration` | variable (when top-level) |
| `import_statement` | import |
| `export_statement` | export (extract inner declaration) |
| `export_default_declaration` | default export |

**Python nodes to extract:**

| Tree-sitter Node Type | Maps To |
|----------------------|---------|
| `function_definition` | function |
| `class_definition` | class (with methods as children) |
| `import_statement` | import |
| `import_from_statement` | import |
| `assignment` (module-level) | variable |

**For each extracted node, populate:**
- `type`: normalized type string (e.g., "function", "class", "import")
- `name`: the symbol name
- `text`: full text content of the node
- `startPosition` / `endPosition`: from Tree-sitter node
- `children`: recursively extracted child symbols (e.g., methods inside a class)

**Critical detail — export detection:**
For TypeScript/JavaScript, check if a node is wrapped in an `export_statement`. This information is needed by the differ/categorizer to determine if a change is breaking (public API) vs. internal.

Approach: When extracting, check if the node's parent (or grandparent) is an `export_statement`. Add a simple marker in the `type` field like `"exported_function"` or use a convention. However, since `ASTNode.type` should stay clean, the better approach is to prefix the name or add metadata.

**Recommended approach:** Store the original Tree-sitter node type in `ASTNode.type` (e.g., `"function"`, `"class"`) and encode export status in the name using a convention that the differ can detect. Specifically: if exported, the `text` field will contain `export` keyword — the differ can check for this.

---

## Module 2: Differ (`src/differ/index.ts`)

### Implementation

```typescript
import type { IDiffer, ASTNode, SemanticChange, SupportedLanguage } from '../types.js';
import { Categorizer } from '../categorizer/index.js';

export class Differ implements IDiffer {
  private categorizer: Categorizer;

  constructor(categorizer?: Categorizer);
  diff(before: ASTNode[], after: ASTNode[], language: SupportedLanguage): SemanticChange[];
}
```

### `diff()` Algorithm

The core algorithm compares two flat lists of `ASTNode[]` (before and after) and detects changes:

#### Step 1: Build Maps
```
beforeMap: Map<string, ASTNode>  — key = "type:name" (e.g., "function:handleAuth")
afterMap:  Map<string, ASTNode>  — same structure
```

#### Step 2: Detect Removals
For each entry in `beforeMap` not in `afterMap`:
- Check if it was **renamed**: look in `afterMap` for same type + similar `text` content (>80% text overlap after normalizing whitespace). If found → `renameFunction`/`renameVariable`
- Check if it was **moved**: not applicable in single-file diff (moving between files is handled at pipeline level)
- Otherwise → `removeFunction`/`removeClass`/`removeVariable`/`removeImport`/`removeExport`

#### Step 3: Detect Additions
For each entry in `afterMap` not in `beforeMap` (and not already matched as a rename):
- → `addFunction`/`addClass`/`addVariable`/`addImport`/`addExport`

#### Step 4: Detect Modifications
For each entry present in BOTH maps (same type:name key):
- Compare `text` fields. If identical → no change, skip.
- If `text` differs:
  - **Normalize whitespace** (collapse all whitespace to single space, trim). If normalized versions match → `formattingChange` (style)
  - Otherwise, analyze the structural difference:
    - For functions: compare parameters (detect `addParam`, `removeParam`, `renameParam`, `changeParamType`, `changeReturnType`)
    - If only the body changed → `bodyChange`
    - For classes: compare children (methods/properties added/removed)
    - For variables: compare type annotation → `changeVariableType`

#### Step 5: Detect Style-Only Files
After processing all nodes, if a file has changes but ALL changes are `formattingChange`, flag `hasSemanticChanges = false` at the `FileAnalysis` level. (The pipeline orchestrator handles this, but the differ should return the style changes.)

#### Parameter Comparison (for functions)

Extract parameters from function text using simple parsing:
```typescript
function extractParams(funcText: string, language: SupportedLanguage): string[];
```

For TypeScript: match content between first `(` and its matching `)`.
For Python: match content between `def name(` and `)`.

Split by `,` to get individual params. Compare before/after param lists.

#### Export Detection

Check if a node's `text` starts with `export` (for TS/JS). This determines:
- Removing an exported function → `breaking` (not just `refactor`)
- Adding an exported function → `feature`
- Changing an internal function → `fix` or `refactor`

### Edge Cases

1. **Empty before (new file):** Every node in `after` is an addition.
2. **Empty after (deleted file):** Every node in `before` is a removal.
3. **Identical files:** Return empty array (no changes).
4. **Only whitespace changes:** Return `formattingChange` entries.

---

## Module 3: Categorizer (`src/categorizer/index.ts`)

### Implementation

```typescript
import type { ICategorizer, SemanticChange, ChangeCategory, ChangeType } from '../types.js';

export class Categorizer implements ICategorizer {
  categorize(change: Omit<SemanticChange, 'category'>): ChangeCategory;
}
```

### Categorization Rules

| ChangeType | Exported? | Category | Rationale |
|-----------|-----------|----------|-----------|
| `removeFunction` | yes | `breaking` | Public API removal |
| `removeFunction` | no | `refactor` | Internal cleanup |
| `removeMethod` | yes (class exported) | `breaking` | Public API change |
| `removeMethod` | no | `refactor` | Internal cleanup |
| `removeExport` | — | `breaking` | Public API removal |
| `removeParam` | yes | `breaking` | Callers must update |
| `removeParam` | no | `fix` | Internal signature change |
| `changeParamType` | yes | `breaking` | Type contract change |
| `changeParamType` | no | `fix` | Internal change |
| `changeReturnType` | yes | `breaking` | Type contract change |
| `changeReturnType` | no | `fix` | Internal change |
| `removeProperty` | yes | `breaking` | Interface contract |
| `addFunction` | yes | `feature` | New public API |
| `addFunction` | no | `refactor` | Internal addition |
| `addClass` | yes | `feature` | New public API |
| `addMethod` | yes | `feature` | New capability |
| `addExport` | — | `feature` | New public API |
| `addParam` | — | `feature` | Extended capability (assumes default value) |
| `addProperty` | yes | `feature` | Interface extension |
| `addImport` | — | `refactor` | Dependency change |
| `removeImport` | — | `refactor` | Dependency cleanup |
| `addVariable` | no | `refactor` | Internal |
| `removeVariable` | no | `refactor` | Internal cleanup |
| `renameFunction` | — | `refactor` | Rename |
| `renameVariable` | — | `refactor` | Rename |
| `renameParam` | — | `refactor` | Rename |
| `moveFunction` | — | `refactor` | Structural move |
| `changeVariableType` | — | `refactor` | Type adjustment |
| `bodyChange` | — | `fix` | Logic modification |
| `formattingChange` | — | `style` | No semantic impact |

### Implementation Notes

- The `isExported` flag on `SemanticChange` drives the breaking/non-breaking distinction
- When `isExported` is `undefined`, default to non-breaking (assume internal)
- The categorizer is a **pure function** — no side effects, no state

---

## Test Fixtures

### `tests/fixtures/typescript/before-functions.ts`
```typescript
export function validateSession(token: string): boolean {
  return token.length > 0;
}

export function handleAuth(ctx: any): void {
  console.log(ctx);
}

function internalHelper(x: number): number {
  return x * 2;
}
```

### `tests/fixtures/typescript/after-functions.ts`
```typescript
export function authenticateRequest(req: Request): boolean {
  return req.headers.has('authorization');
}

export function handleAuth(context: any, verbose: boolean = false): void {
  if (verbose) console.log(context);
}

function internalHelper(x: number): number {
  return x * 3;
}
```

Expected changes:
- `removeFunction` validateSession (exported) → **breaking**
- `addFunction` authenticateRequest (exported) → **feature**
- `renameParam` handleAuth: ctx → context → **refactor**
- `addParam` handleAuth: verbose → **feature**
- `bodyChange` internalHelper → **fix**

### `tests/fixtures/typescript/before-style.ts`
```typescript
export function greet( name: string ) {
  return "Hello, "  +  name
}
```

### `tests/fixtures/typescript/after-style.ts`
```typescript
export function greet(name: string) {
  return "Hello, " + name;
}
```

Expected: `formattingChange` → **style**, `hasSemanticChanges = false`

### `tests/fixtures/python/before-classes.py`
```python
class UserService:
    def __init__(self, db):
        self.db = db

    def get_user(self, user_id: int):
        return self.db.find(user_id)

    def delete_user(self, user_id: int):
        self.db.delete(user_id)
```

### `tests/fixtures/python/after-classes.py`
```python
class UserService:
    def __init__(self, db, cache):
        self.db = db
        self.cache = cache

    def get_user(self, user_id: int):
        cached = self.cache.get(user_id)
        if cached:
            return cached
        return self.db.find(user_id)

    def find_users(self, query: str):
        return self.db.search(query)
```

Expected changes:
- `addParam` __init__: cache → **feature**
- `bodyChange` get_user → **fix**
- `removeMethod` delete_user → **breaking** (assume class is public)
- `addMethod` find_users → **feature**

---

## Test Specifications

### `tests/unit/parser.test.ts`

```typescript
describe('Parser', () => {
  let parser: Parser;

  beforeAll(async () => {
    parser = new Parser();
    await parser.initialize();
  });

  it('should extract function declarations from TypeScript');
  it('should extract class declarations with methods from TypeScript');
  it('should extract import/export statements from TypeScript');
  it('should extract arrow functions assigned to variables');
  it('should extract function definitions from Python');
  it('should extract class definitions with methods from Python');
  it('should extract import statements from Python');
  it('should return empty array for empty source');
  it('should handle source with syntax errors gracefully');
  it('should report supportsLanguage correctly');
});
```

### `tests/unit/differ.test.ts`

```typescript
describe('Differ', () => {
  it('should detect added functions');
  it('should detect removed functions');
  it('should detect renamed functions (similar body)');
  it('should detect added parameters');
  it('should detect removed parameters');
  it('should detect renamed parameters');
  it('should detect body-only changes');
  it('should detect formatting-only changes');
  it('should handle new file (empty before)');
  it('should handle deleted file (empty after)');
  it('should detect class method additions');
  it('should detect class method removals');
  it('should set isExported correctly for exported symbols');
});
```

### `tests/unit/categorizer.test.ts`

```typescript
describe('Categorizer', () => {
  it('should categorize removed exported function as breaking');
  it('should categorize removed non-exported function as refactor');
  it('should categorize added exported function as feature');
  it('should categorize added non-exported function as refactor');
  it('should categorize parameter rename as refactor');
  it('should categorize body change as fix');
  it('should categorize formatting change as style');
  it('should categorize removed export as breaking');
  it('should categorize added export as feature');
});
```

---

## What NOT to Implement

**Do NOT create or modify:**
- `src/git/` — Builder B owns Git integration
- `src/cli/` — Builder B owns CLI
- `src/formatter/` — Builder B owns formatters
- `src/index.ts` — Builder B owns the pipeline orchestrator
- `tests/integration/` — Builder B owns integration tests

**Do NOT:**
- Import `simple-git` or any Git-related package
- Read files from disk (you receive source strings as input)
- Write to stdout (you return data structures)
- Handle CLI arguments

**You produce data. Builder B consumes it.**
