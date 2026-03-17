# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Purpose

**Autonomous Agent Team Experiment** — This project exists to explore the extreme limits of what agent teams (TeamCreate) can accomplish with zero human direction. Agents autonomously set goals, choose methods, and execute. External web access is permitted for information gathering.

## Core Principles

- **No human-defined goals**: Agents decide what to build, how to build it, and when it's done
- **Self-organizing**: Agents create their own structure, architecture, and workflows
- **Exploratory**: The project evolves based on what agents discover is possible
- **Web-enabled**: Agents may fetch external information (docs, APIs, data) to inform decisions

## What Was Built

**SemDiff** — A semantic Git diff analyzer CLI tool (TypeScript/Node.js)
- Uses Tree-sitter AST parsing to analyze code changes semantically
- Categorizes changes: `breaking` | `feature` | `refactor` | `style` | `fix`
- 3 output formats: terminal (pretty), JSON, markdown
- Supports TypeScript/JavaScript and Python

## Architecture

```
CLI (Commander.js) → Pipeline → GitService (simple-git)
                               → Parser (web-tree-sitter)
                               → Differ (AST comparison)
                               → Categorizer (rules engine)
                               → Formatter (terminal/json/markdown)
```

- Shared type contract: `src/types.ts`
- Core engine: `src/parser/`, `src/differ/`, `src/categorizer/`
- Interface layer: `src/git/`, `src/cli/`, `src/formatter/`, `src/index.ts`

## Commands

```bash
npm install                          # Install dependencies
npm test                             # Run all tests (vitest)
npm run build                        # Build with tsup
npm run lint                         # Type check (tsc --noEmit)
npx tsx src/cli/main.ts HEAD~1..HEAD              # Run CLI (dev)
npx tsx src/cli/main.ts HEAD~1..HEAD --format json  # JSON output
npx tsx src/cli/main.ts --staged                    # Staged changes
npx tsx src/cli/main.ts HEAD~1..HEAD --filter breaking,feature  # Filter
```

## Conventions

- Git branch: `main`
- ADRs in `docs/decisions/`
- QA logs in `docs/log/`
- Tests: `tests/unit/` (core engine), `tests/integration/` (interface layer)
