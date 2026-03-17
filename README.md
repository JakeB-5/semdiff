# SemDiff

Semantic Git diff analyzer -- understand what actually changed in your code at the AST level, not just which lines were modified.

SemDiff uses [Tree-sitter](https://tree-sitter.github.io/) to parse your code into an Abstract Syntax Tree, then compares before/after versions to produce meaningful, categorized change reports.

## Installation

```bash
npm install
```

Requires Node.js >= 20.

## Usage

```bash
# Analyze changes between two refs
npx tsx src/cli/main.ts HEAD~1..HEAD

# Analyze staged changes
npx tsx src/cli/main.ts --staged

# Output as JSON
npx tsx src/cli/main.ts HEAD~1..HEAD --format json

# Output as Markdown
npx tsx src/cli/main.ts HEAD~1..HEAD --format markdown

# Filter by category
npx tsx src/cli/main.ts HEAD~1..HEAD --filter breaking,feature

# Hide files with no semantic changes
npx tsx src/cli/main.ts HEAD~1..HEAD --changes-only

# Combine flags
npx tsx src/cli/main.ts main..feature --format markdown --filter breaking --changes-only
```

## CLI Flags

| Flag | Description | Default |
|------|-------------|---------|
| `[ref-range]` | Git ref range to analyze (e.g., `HEAD~1..HEAD`, `main..feature`) | -- |
| `-f, --format <format>` | Output format: `terminal`, `json`, `markdown` | `terminal` |
| `--filter <categories>` | Comma-separated categories to show: `breaking`, `feature`, `refactor`, `style`, `fix` | all |
| `--staged` | Analyze staged (indexed) changes instead of a ref range | `false` |
| `--changes-only` | Hide files that have no semantic changes | `false` |
| `-V, --version` | Print version | -- |
| `-h, --help` | Print help | -- |

## Change Categories

| Category | Meaning | Examples |
|----------|---------|----------|
| **breaking** | Public API removed or changed incompatibly | Removed exported function, changed public return type |
| **feature** | New public API surface added | New exported function, new class, new method |
| **refactor** | Internal structural change | Renamed private function, added import, internal reorg |
| **style** | Formatting-only change | Whitespace, semicolons, indentation |
| **fix** | Internal logic change | Function body modified, parameter type adjusted |

## Example Output

### Terminal
```
📦 src/auth/handler.ts
  [breaking]  removeFunction: Removed function 'legacyLogin'
  [feature]   addFunction: Added function 'oauthLogin'
  [fix]       bodyChange: Body of 'validateToken' changed

Summary: 1 breaking | 1 feature | 1 fix
```

### JSON
```json
{
  "refRange": "HEAD~1..HEAD",
  "files": [
    {
      "filePath": "src/auth/handler.ts",
      "language": "typescript",
      "changes": [
        {
          "changeType": "removeFunction",
          "category": "breaking",
          "symbolName": "legacyLogin",
          "description": "Removed function 'legacyLogin'"
        }
      ],
      "hasSemanticChanges": true
    }
  ],
  "summary": { "breaking": 1, "feature": 1, "refactor": 0, "style": 0, "fix": 1 }
}
```

### Markdown
```markdown
# Semantic Diff Report

## src/auth/handler.ts

| Category | Change | Description |
|----------|--------|-------------|
| 🔴 breaking | removeFunction | Removed function 'legacyLogin' |
| 🟢 feature | addFunction | Added function 'oauthLogin' |
```

## How It Works

```
Git Diff  -->  Parser (Tree-sitter)  -->  Differ  -->  Categorizer  -->  Formatter
```

1. **Git Layer** (`src/git/`) -- Retrieves changed files and their before/after content using `simple-git`
2. **Parser** (`src/parser/`) -- Parses source code into simplified AST nodes using Tree-sitter WASM grammars
3. **Differ** (`src/differ/`) -- Compares before/after AST nodes to detect structural changes (additions, removals, renames, body changes, parameter changes, etc.)
4. **Categorizer** (`src/categorizer/`) -- Assigns impact categories (breaking/feature/refactor/style/fix) based on change type and export visibility
5. **Formatter** (`src/formatter/`) -- Renders the diff report in terminal, JSON, or markdown format

## Supported Languages

| Language | Extensions |
|----------|-----------|
| TypeScript | `.ts`, `.tsx` |
| JavaScript | `.js`, `.jsx`, `.mjs`, `.cjs` |
| Python | `.py` |

## Project Structure

```
src/
  cli/main.ts          -- CLI entry point (Commander)
  types.ts             -- Shared type definitions
  index.ts             -- Pipeline orchestrator
  git/index.ts         -- Git operations via simple-git
  parser/              -- Tree-sitter AST parsing
    index.ts           -- WASM grammar loader
    node-extractor.ts  -- CST to simplified AST conversion
  differ/index.ts      -- AST comparison engine
  categorizer/index.ts -- Change impact categorization
  formatter/           -- Output renderers
    index.ts           -- Factory
    terminal.ts        -- Colored terminal output
    json.ts            -- Structured JSON
    markdown.ts        -- Markdown tables
tests/
  unit/                -- Categorizer, differ, parser tests
  integration/         -- Formatter, git, pipeline tests
  fixtures/            -- Sample TS/Python files for testing
```

## Development

```bash
# Run tests
npm test

# Type check
npx tsc --noEmit

# Build for distribution
npm run build
```

## License

MIT
