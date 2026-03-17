# Architecture Decision: SemDiff System Design

**Date:** 2026-03-17
**Status:** Accepted
**Author:** Architect Agent

---

## Overview

SemDiff is a pipeline-based CLI tool. Data flows linearly from Git through parsing, diffing, categorization, and formatting. Each stage is a standalone module with a well-defined interface.

---

## Module Dependency Graph

```
CLI (Commander.js)
 │
 ▼
Pipeline Orchestrator (src/index.ts)
 │
 ├──▶ GitService (src/git/)
 │      │
 │      └── simple-git → reads file contents at refs
 │
 ├──▶ Parser (src/parser/)
 │      │
 │      └── web-tree-sitter + tree-sitter-wasms → builds ASTs
 │
 ├──▶ Differ (src/differ/)
 │      │
 │      ├── uses Parser output (ASTNode[])
 │      └── calls Categorizer for each change
 │
 ├──▶ Categorizer (src/categorizer/)
 │      │
 │      └── pure function: change context → ChangeCategory
 │
 └──▶ Formatter (src/formatter/)
        │
        ├── TerminalFormatter (chalk + cli-table3)
        ├── JsonFormatter (JSON.stringify)
        └── MarkdownFormatter (template strings)
```

**Key rule:** Arrows point downward only. No circular dependencies. Each module imports only from `types.ts` and its own dependencies.

---

## Data Flow

```
User Input          "semdiff HEAD~1..HEAD --format terminal"
     │
     ▼
CLI Parser          → CLIOptions { refRange: "HEAD~1..HEAD", format: "terminal", ... }
     │
     ▼
GitService          → GitFileChange[] (file paths + before/after source content)
     │
     ▼
For each file:
  Parser            → ASTNode[] (before), ASTNode[] (after)
     │
     ▼
  Differ            → SemanticChange[] (comparing before vs after ASTs)
     │  (calls)
     └► Categorizer → ChangeCategory for each change
     │
     ▼
  FileAnalysis      → { filePath, language, changes, hasSemanticChanges }
     │
     ▼
DiffReport          → { refRange, files, summary, totalFiles, filesWithChanges }
     │
     ▼
Formatter           → formatted string (terminal / JSON / markdown)
     │
     ▼
stdout              → printed to console
```

---

## Key Design Decisions

### 1. Web-Tree-Sitter over Native Bindings

**Decision:** Use `web-tree-sitter` (WASM) instead of `node-tree-sitter` (native).

**Rationale:**
- No native compilation required (no node-gyp, no build tools)
- Works on all platforms without pre-built binaries
- `tree-sitter-wasms` provides pre-compiled WASM grammar files
- Slight performance cost is acceptable for a CLI tool

**Trade-off:** WASM initialization is async and adds ~100-200ms startup. We mitigate by initializing once and reusing the parser instance.

### 2. Simplified AST Representation

**Decision:** Extract a simplified `ASTNode[]` from Tree-sitter's full CST rather than comparing raw trees.

**Rationale:**
- Tree-sitter produces a Concrete Syntax Tree (CST) with every token. Comparing CSTs would flag whitespace and formatting as structural changes.
- By extracting only semantically meaningful nodes (functions, classes, variables, imports, exports), we get clean semantic diffs.
- The `ASTNode` type is language-agnostic — the parser normalizes language-specific constructs into a common shape.

### 3. Categorization as a Separate Module

**Decision:** The categorizer is a standalone pure-function module, not embedded in the differ.

**Rationale:**
- Categorization rules are the most likely to change (e.g., "is adding an optional param breaking or feature?")
- Keeping it separate makes rules testable in isolation
- Different projects might want different categorization rules in the future

### 4. Pipeline Architecture (Not Plugin-Based)

**Decision:** Linear pipeline, not an extensible plugin system.

**Rationale:**
- This is a v0.1 tool. A plugin system would be over-engineering.
- The pipeline is simple: git → parse → diff → categorize → format → output.
- Each stage has a clear interface. Refactoring to plugins later is straightforward if needed.

### 5. Formatter Strategy Pattern

**Decision:** Three formatters implementing a common `IFormatter` interface, selected at runtime by CLI flag.

**Rationale:**
- Clean separation of concerns — formatters only know about `DiffReport`
- Easy to add new formats later
- Each formatter is independently testable with snapshot tests

---

## Error Handling Strategy

### Principles

1. **Fail fast on unrecoverable errors** — invalid Git repo, invalid ref range → exit with clear message
2. **Degrade gracefully on per-file errors** — if one file fails to parse, report the error and continue with other files
3. **Typed errors** — all errors use `SemDiffError` with an `ErrorCode` for programmatic handling

### Error Flow

```
Git errors (NOT_A_GIT_REPO, REF_NOT_FOUND)
  → SemDiffError thrown → CLI catches → prints user-friendly message → exit(1)

Parse errors (unsupported language, WASM init failure)
  → Per-file: caught by pipeline, file skipped with warning
  → Global (init failure): SemDiffError → exit(1)

Diff errors (unexpected AST structure)
  → Caught per-file, file reported as "analysis failed" → continue
```

### Exit Codes

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | Runtime error (Git error, parser init failure) |
| 2 | Invalid arguments (bad ref range, unknown format) |

---

## Testing Strategy

### Unit Tests (Builder A focus)

| Module | Test Approach |
|--------|--------------|
| Parser | Parse known TypeScript/Python snippets → assert ASTNode structure |
| Differ | Compare known before/after ASTNode arrays → assert SemanticChange list |
| Categorizer | Feed SemanticChange-like inputs → assert correct ChangeCategory |

### Integration Tests (Builder B focus)

| Module | Test Approach |
|--------|--------------|
| GitService | Use a temp Git repo (created in test setup) with known commits |
| Formatter | Snapshot tests — format a known DiffReport → compare output string |
| Pipeline | End-to-end test with fixture repo → verify complete DiffReport |

### Test Fixtures

Located in `tests/fixtures/`:
- `typescript/` — pairs of before/after `.ts` files exercising each change type
- `python/` — pairs of before/after `.py` files

Each fixture pair tests a specific scenario (e.g., "function added", "param removed", "formatting only").

### Coverage Target

- Core modules (parser, differ, categorizer): >80%
- Formatters: snapshot coverage for all three formats
- Git service: basic happy-path + error cases

---

## Directory Structure

```
semdiff/
├── src/
│   ├── types.ts              # Shared types (integration contract)
│   ├── index.ts              # Pipeline orchestrator (entry for library use)
│   ├── parser/
│   │   ├── index.ts          # Parser implementation (IParser)
│   │   └── node-extractor.ts # Language-specific AST node extraction
│   ├── differ/
│   │   └── index.ts          # Differ implementation (IDiffer)
│   ├── categorizer/
│   │   └── index.ts          # Categorizer implementation (ICategorizer)
│   ├── git/
│   │   └── index.ts          # Git service implementation (IGitService)
│   ├── cli/
│   │   └── main.ts           # CLI entry point (Commander.js setup)
│   └── formatter/
│       ├── index.ts           # Formatter factory (selects by OutputFormat)
│       ├── terminal.ts        # Pretty terminal output (chalk)
│       ├── json.ts            # JSON output
│       └── markdown.ts        # Markdown output
├── tests/
│   ├── fixtures/
│   │   ├── typescript/        # Before/after TS file pairs
│   │   └── python/            # Before/after Python file pairs
│   ├── unit/
│   │   ├── parser.test.ts
│   │   ├── differ.test.ts
│   │   └── categorizer.test.ts
│   └── integration/
│       ├── git.test.ts
│       ├── formatter.test.ts
│       └── pipeline.test.ts
├── docs/
│   ├── decisions/
│   │   ├── 001-project-goal.md
│   │   └── 002-architecture.md
│   ├── builder-a-guide.md
│   └── builder-b-guide.md
├── package.json
├── tsconfig.json
├── tsup.config.ts
└── vitest.config.ts
```
