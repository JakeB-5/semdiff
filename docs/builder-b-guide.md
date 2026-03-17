# Builder B: Interface Layer Implementation Guide

**Role:** Build everything that connects the core engine to the user — Git integration, CLI, output formatting, and the pipeline orchestrator.

**Key deliverable:** Given a Git ref range, coordinate the full pipeline end-to-end and render output in three formats.

---

## Files to Create

| File | Purpose |
|------|---------|
| `src/git/index.ts` | `GitService` class implementing `IGitService` |
| `src/cli/main.ts` | CLI entry point with Commander.js |
| `src/formatter/index.ts` | Formatter factory function |
| `src/formatter/terminal.ts` | `TerminalFormatter` implementing `IFormatter` |
| `src/formatter/json.ts` | `JsonFormatter` implementing `IFormatter` |
| `src/formatter/markdown.ts` | `MarkdownFormatter` implementing `IFormatter` |
| `src/index.ts` | Pipeline orchestrator implementing `IPipeline` |
| `tests/integration/git.test.ts` | Git service tests |
| `tests/integration/formatter.test.ts` | Formatter snapshot tests |
| `tests/integration/pipeline.test.ts` | End-to-end pipeline tests |

---

## Module 1: Git Service (`src/git/index.ts`)

### Implementation

```typescript
import type { IGitService, GitFileChange, RefRange, SupportedLanguage } from '../types.js';
import { EXTENSION_LANGUAGE_MAP, SemDiffError } from '../types.js';
import simpleGit, { SimpleGit } from 'simple-git';

export class GitService implements IGitService {
  private git: SimpleGit;

  constructor(workingDir?: string);
  async getChangedFiles(refRange: RefRange): Promise<GitFileChange[]>;
  async getStagedChanges(): Promise<GitFileChange[]>;
  parseRefRange(input: string): RefRange;
  async validateRepository(): Promise<boolean>;
}
```

### `constructor(workingDir?)`

```typescript
constructor(workingDir?: string) {
  this.git = simpleGit(workingDir ?? process.cwd());
}
```

### `validateRepository()`

```typescript
async validateRepository(): Promise<boolean> {
  try {
    await this.git.revparse(['--is-inside-work-tree']);
    return true;
  } catch {
    return false;
  }
}
```

### `parseRefRange(input)` Behavior

Parse various Git ref range formats:

| Input | from | to |
|-------|------|----|
| `HEAD~1..HEAD` | `HEAD~1` | `HEAD` |
| `HEAD~3` | `HEAD~3` | `HEAD` |
| `main..feature` | `main` | `feature` |
| `abc123..def456` | `abc123` | `def456` |
| `abc123` | `abc123~1` | `abc123` |

```typescript
parseRefRange(input: string): RefRange {
  const raw = input;
  if (input.includes('..')) {
    const [from, to] = input.split('..');
    return { from, to, raw };
  }
  // Single ref like "HEAD~3" means "HEAD~3..HEAD"
  if (input.startsWith('HEAD~')) {
    return { from: input, to: 'HEAD', raw };
  }
  // Single commit hash — compare with its parent
  return { from: `${input}~1`, to: input, raw };
}
```

### `getChangedFiles(refRange)` Behavior

1. Run `git diff --name-status <from> <to>` to get list of changed files with status
2. Filter to only supported languages (check extension against `EXTENSION_LANGUAGE_MAP`)
3. For each file:
   - Get before content: `git show <from>:<filepath>` (empty string if file is new)
   - Get after content: `git show <to>:<filepath>` (empty string if file is deleted)
   - Determine status: A (added), D (deleted), M (modified), R (renamed)
4. Return `GitFileChange[]`

**Using simple-git:**
```typescript
// Get diff summary
const diff = await this.git.diffSummary([refRange.from, refRange.to]);

// Get file content at a ref
const content = await this.git.show([`${ref}:${filePath}`]);
```

**Handle renames:** `simple-git` diff summary includes rename info. Map `R` status to `renamed` and extract old/new paths.

**Error handling:**
- If a ref doesn't exist → throw `SemDiffError` with `REF_NOT_FOUND`
- If `git show` fails for a file (e.g., binary) → skip file, log warning

### `getStagedChanges()` Behavior

Similar to `getChangedFiles` but compares staged changes against HEAD:
```typescript
const diff = await this.git.diffSummary(['--cached']);
```

For before content: `git show HEAD:<filepath>`
For after content: `git show :<filepath>` (staged version from index)

---

## Module 2: CLI (`src/cli/main.ts`)

### Implementation

```typescript
import { Command } from 'commander';
import type { CLIOptions, OutputFormat, ChangeCategory } from '../types.js';
import { SemDiffError } from '../types.js';

const program = new Command();

program
  .name('semdiff')
  .description('Semantic Git diff analyzer — understand what actually changed')
  .version('0.1.0')
  .argument('[ref-range]', 'Git ref range (e.g., HEAD~1..HEAD)')
  .option('-f, --format <format>', 'Output format: terminal, json, markdown', 'terminal')
  .option('--filter <categories>', 'Filter by categories (comma-separated)', '')
  .option('--staged', 'Analyze staged changes', false)
  .option('--changes-only', 'Hide files with no semantic changes', false)
  .action(async (refRange: string | undefined, opts: any) => {
    // ... build CLIOptions, run pipeline, handle errors
  });

program.parse();
```

### Action Handler Logic

```typescript
async function run(refRange: string | undefined, opts: any): Promise<void> {
  // 1. Build CLIOptions
  const options: CLIOptions = {
    format: validateFormat(opts.format),
    filter: opts.filter ? parseFilter(opts.filter) : undefined,
    staged: opts.staged,
    changesOnly: opts.changesOnly,
    refRange: refRange,
  };

  // 2. Validate: must have refRange or --staged
  if (!options.refRange && !options.staged) {
    console.error('Error: Please provide a ref range (e.g., HEAD~1..HEAD) or use --staged');
    process.exit(2);
  }

  // 3. Run pipeline
  try {
    const { Pipeline } = await import('../index.js');
    const pipeline = new Pipeline();
    const report = await pipeline.analyze(options);

    // 4. Format and output
    const { createFormatter } = await import('../formatter/index.js');
    const formatter = createFormatter(options.format);
    const output = formatter.format(report, {
      filter: options.filter,
      changesOnly: options.changesOnly,
    });

    console.log(output);
  } catch (err) {
    if (err instanceof SemDiffError) {
      console.error(`Error [${err.code}]: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}
```

### Helper Functions

```typescript
function validateFormat(format: string): OutputFormat {
  if (!['terminal', 'json', 'markdown'].includes(format)) {
    console.error(`Invalid format: ${format}. Use: terminal, json, markdown`);
    process.exit(2);
  }
  return format as OutputFormat;
}

function parseFilter(filter: string): ChangeCategory[] {
  const valid: ChangeCategory[] = ['breaking', 'feature', 'refactor', 'style', 'fix'];
  const categories = filter.split(',').map(s => s.trim()) as ChangeCategory[];
  for (const cat of categories) {
    if (!valid.includes(cat)) {
      console.error(`Invalid category: ${cat}. Use: ${valid.join(', ')}`);
      process.exit(2);
    }
  }
  return categories;
}
```

---

## Module 3: Formatters (`src/formatter/`)

### Factory (`src/formatter/index.ts`)

```typescript
import type { IFormatter, OutputFormat } from '../types.js';
import { TerminalFormatter } from './terminal.js';
import { JsonFormatter } from './json.js';
import { MarkdownFormatter } from './markdown.js';

export function createFormatter(format: OutputFormat): IFormatter {
  switch (format) {
    case 'terminal': return new TerminalFormatter();
    case 'json':     return new JsonFormatter();
    case 'markdown': return new MarkdownFormatter();
  }
}
```

### Terminal Formatter (`src/formatter/terminal.ts`)

**Target output:**
```
📦 src/auth/middleware.ts
  [breaking] removeFunction: removed function `validateSession` (was exported)
  [feature]  addFunction: added function `authenticateRequest` (exported)
  [refactor] renameParam: `handleAuth` parameter `ctx` renamed to `context`

📦 src/utils/helpers.ts
  [style] No semantic changes (formatting only)

Summary: 1 breaking | 2 features | 1 refactor | 1 style | 1 fix
```

**Implementation details:**
- Use `chalk` for colors:
  - `breaking` → `chalk.red`
  - `feature` → `chalk.green`
  - `refactor` → `chalk.yellow`
  - `style` → `chalk.gray`
  - `fix` → `chalk.blue`
- File paths: `chalk.bold`
- Category tags: `chalk.bold` + category color, padded to 10 chars for alignment
- Summary line at the bottom with colored counts

```typescript
import chalk from 'chalk';
import type { IFormatter, DiffReport, FormatOptions, FileAnalysis, ChangeCategory } from '../types.js';

export class TerminalFormatter implements IFormatter {
  format(report: DiffReport, options?: FormatOptions): string;
  private formatFile(file: FileAnalysis): string;
  private formatSummary(summary: Record<ChangeCategory, number>): string;
  private categoryColor(category: ChangeCategory): chalk.ChalkFunction;
}
```

**Filtering:** If `options.filter` is set, only show changes matching those categories. If `options.changesOnly` is set, skip files where `hasSemanticChanges === false`.

### JSON Formatter (`src/formatter/json.ts`)

Simply serialize the `DiffReport` to pretty-printed JSON:

```typescript
export class JsonFormatter implements IFormatter {
  format(report: DiffReport, options?: FormatOptions): string {
    const filtered = this.applyFilters(report, options);
    return JSON.stringify(filtered, null, 2);
  }
}
```

Apply the same filtering (by category, changesOnly) before serializing.

### Markdown Formatter (`src/formatter/markdown.ts`)

**Target output:**
```markdown
# Semantic Diff Report

**Ref Range:** `HEAD~1..HEAD`

## src/auth/middleware.ts

| Category | Change | Description |
|----------|--------|-------------|
| 🔴 breaking | removeFunction | removed function `validateSession` (was exported) |
| 🟢 feature | addFunction | added function `authenticateRequest` (exported) |

## Summary

| Category | Count |
|----------|-------|
| Breaking | 1 |
| Feature | 2 |
| Refactor | 1 |
| Style | 1 |
| Fix | 1 |
| **Total** | **6** |
```

Use emoji indicators: 🔴 breaking, 🟢 feature, 🟡 refactor, ⚪ style, 🔵 fix.

---

## Module 4: Pipeline Orchestrator (`src/index.ts`)

### Implementation

```typescript
import type { IPipeline, CLIOptions, DiffReport, FileAnalysis, ChangeSummary, GitFileChange } from './types.js';
import { EXTENSION_LANGUAGE_MAP, SemDiffError } from './types.js';
import { GitService } from './git/index.js';
import { Parser } from './parser/index.js';
import { Differ } from './differ/index.js';
import { Categorizer } from './categorizer/index.js';

export class Pipeline implements IPipeline {
  private git: GitService;
  private parser: Parser;
  private differ: Differ;

  constructor();
  async analyze(options: CLIOptions): Promise<DiffReport>;
  private async analyzeFile(file: GitFileChange): Promise<FileAnalysis | null>;
  private computeSummary(files: FileAnalysis[]): ChangeSummary;
}
```

### `analyze()` Flow

```typescript
async analyze(options: CLIOptions): Promise<DiffReport> {
  // 1. Validate Git repo
  const isRepo = await this.git.validateRepository();
  if (!isRepo) {
    throw new SemDiffError('Not a Git repository', 'NOT_A_GIT_REPO');
  }

  // 2. Initialize parser (loads WASM grammars)
  await this.parser.initialize();

  // 3. Get changed files
  let files: GitFileChange[];
  let refRange: string;

  if (options.staged) {
    files = await this.git.getStagedChanges();
    refRange = 'staged';
  } else {
    const parsed = this.git.parseRefRange(options.refRange!);
    files = await this.git.getChangedFiles(parsed);
    refRange = parsed.raw;
  }

  // 4. Analyze each file
  const analyses: FileAnalysis[] = [];
  for (const file of files) {
    try {
      const analysis = await this.analyzeFile(file);
      if (analysis) analyses.push(analysis);
    } catch (err) {
      // Log warning, continue with other files
      console.error(`Warning: Failed to analyze ${file.filePath}: ${err}`);
    }
  }

  // 5. Build report
  const summary = this.computeSummary(analyses);

  return {
    refRange,
    files: analyses,
    summary,
    totalFiles: analyses.length,
    filesWithChanges: analyses.filter(f => f.hasSemanticChanges).length,
  };
}
```

### `analyzeFile()` Flow

```typescript
private async analyzeFile(file: GitFileChange): Promise<FileAnalysis | null> {
  // Determine language from extension
  const ext = path.extname(file.filePath);
  const language = EXTENSION_LANGUAGE_MAP[ext];
  if (!language) return null; // Unsupported language, skip

  // Parse before and after
  const before = file.beforeContent
    ? await this.parser.parse(file.beforeContent, language)
    : [];
  const after = file.afterContent
    ? await this.parser.parse(file.afterContent, language)
    : [];

  // Compute diff
  const changes = this.differ.diff(before, after, language);

  return {
    filePath: file.filePath,
    language,
    changes,
    hasSemanticChanges: changes.some(c => c.category !== 'style'),
  };
}
```

### `computeSummary()`

```typescript
private computeSummary(files: FileAnalysis[]): ChangeSummary {
  const summary: ChangeSummary = { breaking: 0, feature: 0, refactor: 0, style: 0, fix: 0 };
  for (const file of files) {
    for (const change of file.changes) {
      summary[change.category]++;
    }
  }
  return summary;
}
```

---

## Test Specifications

### `tests/integration/git.test.ts`

Tests use a temporary Git repository created in `beforeAll`:

```typescript
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { join } from 'path';
import simpleGit from 'simple-git';

describe('GitService', () => {
  let tmpDir: string;
  let git: SimpleGit;

  beforeAll(async () => {
    // Create temp dir, init git repo, create commits
    tmpDir = await mkdtemp(join(os.tmpdir(), 'semdiff-test-'));
    git = simpleGit(tmpDir);
    await git.init();
    await git.addConfig('user.email', 'test@test.com');
    await git.addConfig('user.name', 'Test');
    // ... create initial commit, then modify files, create second commit
  });

  afterAll(async () => {
    await rm(tmpDir, { recursive: true });
  });

  it('should validate a Git repository');
  it('should reject a non-Git directory');
  it('should parse ref range with ..  notation');
  it('should parse single ref (HEAD~N)');
  it('should parse single commit hash');
  it('should get changed files between two refs');
  it('should get before and after content correctly');
  it('should detect file status (added/deleted/modified)');
  it('should get staged changes');
  it('should filter to supported file extensions only');
  it('should throw SemDiffError for invalid ref');
});
```

### `tests/integration/formatter.test.ts`

Snapshot tests using a hardcoded `DiffReport`:

```typescript
describe('TerminalFormatter', () => {
  it('should format a report with multiple files and categories');
  it('should handle files with no semantic changes');
  it('should filter by category');
  it('should hide unchanged files when changesOnly is true');
  it('should show summary counts');
});

describe('JsonFormatter', () => {
  it('should produce valid JSON');
  it('should include all report fields');
  it('should apply filters');
});

describe('MarkdownFormatter', () => {
  it('should produce valid markdown with tables');
  it('should include summary table');
  it('should apply filters');
});
```

### `tests/integration/pipeline.test.ts`

End-to-end test using a temp Git repo with known TypeScript and Python changes:

```typescript
describe('Pipeline', () => {
  // Setup: create temp repo with two commits containing known changes

  it('should analyze a ref range and produce correct DiffReport');
  it('should handle --staged flag');
  it('should skip unsupported file types');
  it('should continue when one file fails to parse');
  it('should throw NOT_A_GIT_REPO for non-repo directory');
});
```

---

## What NOT to Implement

**Do NOT create or modify:**
- `src/parser/` — Builder A owns the parser
- `src/differ/` — Builder A owns the differ
- `src/categorizer/` — Builder A owns the categorizer
- `tests/unit/` — Builder A owns unit tests
- `tests/fixtures/` — Builder A owns test fixtures

**Do NOT:**
- Parse ASTs or compare syntax trees
- Implement categorization logic
- Write Tree-sitter initialization code

**You consume data structures produced by Builder A's modules.** Import `Parser`, `Differ`, and `Categorizer` from their respective modules and call their public interfaces.

---

## Integration Notes

### Importing Builder A's Modules

```typescript
// In src/index.ts (Pipeline)
import { Parser } from './parser/index.js';
import { Differ } from './differ/index.js';
import { Categorizer } from './categorizer/index.js';
```

Builder A will export:
- `Parser` class from `src/parser/index.ts`
- `Differ` class from `src/differ/index.ts`
- `Categorizer` class from `src/categorizer/index.ts`

All three follow the interfaces defined in `src/types.ts`.

### Pipeline Wiring

```typescript
constructor() {
  this.git = new GitService();
  this.parser = new Parser();
  const categorizer = new Categorizer();
  this.differ = new Differ(categorizer);
}
```

The `Differ` takes a `Categorizer` in its constructor so it can categorize changes as it detects them.
