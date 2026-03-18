# SemDiff Completeness Review

**Date:** 2026-03-17
**Reviewed by:** Architect Agent (autonomous)
**Status:** Issues identified — fix in progress

---

## Summary

SemDiff has solid architectural foundations but several issues prevent it from working as a distributed CLI tool. The most severe is a build configuration mismatch. Beyond that, 5 of 26 ChangeTypes are never produced, interface/type nodes are misclassified, and test coverage has significant blind spots.

---

## Findings

### Critical

| # | Finding | Location | Impact |
|---|---------|----------|--------|
| 1 | **Build output mismatch** — tsup entry is `src/cli/main.ts` (produces `dist/main.js`), but `package.json` bin/main point to `dist/index.js` which won't exist | `tsup.config.ts:4`, `package.json:7-9` | CLI completely broken after build |

### High

| # | Finding | Location | Impact |
|---|---------|----------|--------|
| 2 | **5 ChangeTypes never produced** — `moveFunction`, `changeParamType`, `addProperty`, `removeProperty`, `changePropertyType` defined but no code path creates them | `src/differ/index.ts` | Incomplete change detection |
| 3 | **Interface/type nodes misclassified** — Removing/adding an interface produces `removeFunction`/`addFunction` instead of proper types | `src/differ/index.ts:472-487` | Incorrect output |
| 4 | **Test fixtures never used** — 12 fixture files exist but no test imports them | `tests/fixtures/` | Wasted test assets |
| 5 | **No node-extractor tests** — 388 lines with zero direct tests | `src/parser/node-extractor.ts` | Untested core logic |
| 6 | **No CLI tests** — Zero test coverage for argument parsing, exit codes, error messages | `src/cli/main.ts` | User-facing behavior untested |
| 7 | **No interface property change handling** — `compareChildren` only invoked for `class` nodes, not `interface` | `src/differ/index.ts:347` | Interface changes missed |

### Medium

| # | Finding | Location | Impact |
|---|---------|----------|--------|
| 8 | **Parameter rename double-counting** — Rename produces both `addParam` AND `renameParam` | `src/differ/index.ts:134-176` | Incorrect change counts |
| 9 | **Git rename uses wrong path** — `beforeContent` fetch uses new path instead of `oldFilePath` | `src/git/index.ts:84` | Rename analysis broken |
| 10 | **Unused dependency** — `cli-table3` listed but never imported | `package.json:24` | Unnecessary weight |
| 11 | **Unused module** — `src/utils/helpers.ts` never imported | `src/utils/helpers.ts` | Dead code |
| 12 | **Python has no export detection** — `isExported` checks for `export` keyword (JS-only) | `src/differ/index.ts:42-43` | Python categorization wrong |
| 13 | **Naive textSimilarity** — Prefix-alignment-only heuristic, not edit distance | `src/differ/index.ts:26-39` | Rename false negatives |

### Low

| # | Finding | Location | Impact |
|---|---------|----------|--------|
| 14 | **No LICENSE file** — MIT declared but no file | Project root | npm publishing compliance |
| 15 | **Swallowed parse errors** — Catch returns `[]` on any error | `src/parser/index.ts:78-81` | Silent WASM failures |
| 16 | **Missing .gitignore entries** — `.DS_Store`, `*.log`, `.env`, etc. | `.gitignore` | Git pollution risk |

---

## Fix Priority

| Priority | Findings | Effort |
|----------|----------|--------|
| P0 (must fix) | #1, #2, #3, #7, #8, #9 | Code fixes |
| P1 (should fix) | #4, #5, #6, #10, #11, #12, #13 | Tests + cleanup |
| P2 (nice to have) | #14, #15, #16 | Docs + polish |

---

## Recommended Module Split for Fix Team

### Executor A: Core Code Fixes (P0)
- Fix build config (package.json bin/main + tsup entry alignment)
- Implement `changeParamType` detection in differ
- Add `compareChildren` for interface nodes in differ
- Fix interface/type node classification in differ
- Fix parameter rename double-counting
- Fix git rename beforeContent path
- Improve Python export detection (underscore convention)
- Improve textSimilarity with LCS-based approach

### Executor B: Test & Cleanup Fixes (P1 + P2)
- Wire test fixtures into actual tests
- Add node-extractor unit tests
- Add CLI integration tests
- Remove unused `cli-table3` dependency
- Remove unused `src/utils/helpers.ts`
- Add LICENSE file
- Fix .gitignore
- Improve parse error handling
