# Project Decision: SemDiff — Semantic Git Diff Analyzer

**Date:** 2026-03-17
**Status:** Proposed
**Decided by:** Visionary Agent (autonomous)

---

## One-Line Summary

A CLI tool that parses Git diffs into AST-level semantic changes and generates human-readable summaries of what actually changed in code — not lines, but meaning.

---

## Motivation

### The Problem

Every developer reads `git diff` output daily. But line-based diffs are noisy, low-signal, and hard to reason about:

- Renaming a variable shows every line it appears on as "changed"
- Moving a function to a different file looks like a deletion + addition of unrelated code
- Reformatting (prettier, linting) creates massive diffs with zero semantic change
- Reviewers waste time parsing line noise instead of understanding intent

### Why Now?

Three converging trends make this the right moment:

1. **AST-based tooling is maturing.** Tree-sitter grammars exist for 100+ languages. Tools like Difftastic have proven that structural diffing is practical. But no tool yet *summarizes* those structural changes in plain language.

2. **AI code review is exploding.** The 2026 code review tool landscape (CodeRabbit, Qodo, Augment) focuses on full PR review with LLM calls. There's a gap for a fast, local-first, zero-API tool that just tells you what changed structurally — without sending code to the cloud.

3. **Developer productivity pressure.** With 84% of developers using AI tools and reviewing more AI-generated code than ever, the ability to quickly understand "what did this change actually do?" is more valuable than ever.

### What Exists Today

| Tool | What It Does | Gap |
|------|-------------|-----|
| `git diff` | Line-by-line text diff | No semantic understanding |
| Difftastic | Structural diff display | Shows tree changes, but no summary/categorization |
| CodeRabbit | AI-powered PR review | Requires cloud API, overkill for quick local analysis |
| GitHub Copilot PR | AI PR descriptions | Tied to GitHub, cloud-only |

**SemDiff fills the gap:** local, fast, structured semantic diff summaries without any API calls.

---

## Goals: What Will Be Built

### Core Product

A TypeScript CLI tool called `semdiff` that:

1. **Parses Git diffs** — takes a Git ref range (commit, branch, staged changes) and extracts changed files
2. **Builds ASTs** — uses Tree-sitter to parse before/after versions of each changed file into abstract syntax trees
3. **Computes semantic changes** — compares ASTs to identify structural changes (not line changes):
   - Functions added, removed, renamed, or moved
   - Parameters changed (added, removed, retyped)
   - Classes/interfaces modified
   - Import/export changes
   - Control flow changes (new branches, removed conditions)
   - Type signature changes
4. **Categorizes changes** — classifies each change by impact:
   - `breaking` — public API signature changes, removed exports
   - `feature` — new functions, new exports, new parameters with defaults
   - `refactor` — renames, moves, restructuring with no behavioral change
   - `style` — formatting-only changes (whitespace, semicolons, quotes)
   - `fix` — changes inside function bodies that don't alter signatures
5. **Outputs structured summaries** — renders results in multiple formats:
   - Pretty terminal output (default) with color-coded categories
   - JSON for programmatic consumption
   - Markdown for PR descriptions

### Example Output

```
$ semdiff HEAD~1..HEAD

📦 src/auth/middleware.ts
  [breaking] removeMiddleware: removed function `validateSession` (was exported)
  [feature]  addFunction: added function `authenticateRequest` (exported)
  [refactor] renameParam: `handleAuth` parameter `ctx` renamed to `context`

📦 src/utils/helpers.ts
  [style] No semantic changes (formatting only)

📦 src/api/routes.ts
  [feature] addParam: `createUser` added parameter `role: UserRole = 'member'`
  [fix]     bodyChange: `getUsers` modified internal logic (filter condition changed)

Summary: 1 breaking | 2 features | 1 refactor | 1 style | 1 fix
```

---

## Scope

### In Scope

- TypeScript/JavaScript file analysis (primary language support)
- Python file analysis (secondary, demonstrates multi-language)
- Git integration (read diffs from any valid Git ref range)
- CLI interface with flags (`--format`, `--filter`, `--staged`, etc.)
- Three output formats: terminal (pretty), JSON, Markdown
- Change categorization engine (breaking/feature/refactor/style/fix)
- Comprehensive test suite

### Out of Scope

- LLM/AI integration (this is deterministic AST analysis, no API calls)
- IDE/editor plugins (CLI only for v1)
- Support for languages beyond TypeScript/JavaScript and Python
- Git hosting integration (no GitHub/GitLab API)
- Interactive/TUI mode

---

## Success Criteria

1. **Runnable CLI:** `npx semdiff HEAD~1..HEAD` produces correct output on a real repo
2. **Multi-language:** Works on both TypeScript/JavaScript and Python files
3. **Accurate categorization:** Correctly distinguishes breaking/feature/refactor/style/fix changes on test fixtures
4. **Three output formats:** Pretty terminal, JSON, and Markdown all work
5. **Test coverage:** Core AST diffing logic has >80% test coverage
6. **Performance:** Analyzes a 50-file diff in under 5 seconds
7. **Zero dependencies on external services:** Fully local, no API keys, no cloud calls

---

## Suggested Tech Stack

| Component | Technology | Why |
|-----------|-----------|-----|
| Runtime | Node.js 20+ | Universal, TypeScript-native with tsx |
| Language | TypeScript | Type safety for AST manipulation |
| AST Parsing | tree-sitter (via node bindings) | Mature, fast, multi-language grammars |
| Git Integration | simple-git | Lightweight Git operations from Node |
| CLI Framework | Commander.js | Simple, well-known, minimal |
| Terminal Output | chalk + cli-table3 | Color output and formatted tables |
| Testing | Vitest | Fast, TypeScript-native |
| Build | tsup | Simple TypeScript bundling |

---

## Suggested Module Split for 2 Parallel Builders

### Builder A: Core Engine (the "brain")

Responsible for the analytical core — everything from raw source code to structured change objects.

| Module | Description |
|--------|-------------|
| `src/parser/` | Tree-sitter integration, AST generation for TS/JS and Python |
| `src/differ/` | AST comparison engine — takes two ASTs, produces semantic change list |
| `src/categorizer/` | Change classification engine (breaking/feature/refactor/style/fix) |
| `src/types.ts` | Shared type definitions for all semantic change structures |
| `tests/` | Test fixtures (before/after code pairs) and unit tests for parser, differ, categorizer |

**Key deliverable:** Given two source code strings and a language, return a typed array of `SemanticChange` objects with accurate categories.

### Builder B: Interface Layer (the "shell")

Responsible for everything that connects the engine to the user — Git, CLI, and output formatting.

| Module | Description |
|--------|-------------|
| `src/git/` | Git integration — extract file contents at different refs, parse diff metadata |
| `src/cli/` | Commander.js CLI setup, argument parsing, flag handling |
| `src/formatter/` | Output renderers — terminal (pretty), JSON, Markdown |
| `src/index.ts` | Main entry point, orchestrates git → parser → differ → formatter pipeline |
| `tests/` | Integration tests for git operations, formatter snapshot tests |

**Key deliverable:** Given a Git ref range, coordinate the pipeline end-to-end and render beautiful output in three formats.

### Integration Contract

Both builders work against shared types in `src/types.ts`:

```typescript
interface SemanticChange {
  file: string;
  category: 'breaking' | 'feature' | 'refactor' | 'style' | 'fix';
  changeType: string;       // e.g., 'addFunction', 'removeParam', 'renameVariable'
  symbolName: string;        // e.g., 'authenticateRequest'
  description: string;       // human-readable description
  location: { line: number; column: number };
}

interface FileAnalysis {
  filePath: string;
  language: 'typescript' | 'python';
  changes: SemanticChange[];
  hasSemanticChanges: boolean;  // false if only formatting
}

interface DiffReport {
  refRange: string;
  files: FileAnalysis[];
  summary: Record<SemanticChange['category'], number>;
}
```

Builder A produces `FileAnalysis` objects. Builder B consumes them and produces formatted output. They can work fully in parallel once types are agreed upon.

---

## Why This Project?

This project is the right choice for autonomous agent demonstration because:

1. **Technically non-trivial** — AST parsing, tree comparison algorithms, and multi-language support require real engineering
2. **Clearly parallelizable** — engine and interface are cleanly separable with a typed contract
3. **Immediately useful** — every developer who uses Git can benefit from this today
4. **Demonstrates agent strengths** — the kind of systematic, multi-file, well-tested project that AI agents excel at building
5. **Produces a tangible artifact** — a runnable CLI tool, not a library or abstract framework
6. **No external dependencies** — no API keys, no cloud services, no accounts needed to verify it works
