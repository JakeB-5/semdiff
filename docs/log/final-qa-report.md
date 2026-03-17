# SemDiff Final QA Report

**Date:** 2026-03-17
**QA Engineer:** Agent QA
**Version:** 0.1.0

---

## 1. Test Results Summary

### Unit Tests
| Suite | Tests | Status |
|-------|-------|--------|
| categorizer.test.ts | 9 | PASS |
| differ.test.ts | 13 | PASS |
| parser.test.ts | 10 | PASS |

### Integration Tests
| Suite | Tests | Status |
|-------|-------|--------|
| formatter.test.ts | 11 | PASS |
| git.test.ts | 12 | PASS |
| pipeline.test.ts | 5 | PASS |

**Total: 60/60 tests passing**

### Type Check
- `npx tsc --noEmit` -- Clean, zero errors.

---

## 2. E2E Verification Results

Real-world testing was performed by creating a test branch (`test/qa-verification`) with actual TypeScript changes (new file `src/utils/helpers.ts` with exported functions and a class, and a modification to `src/categorizer/index.ts` adding an exported function).

### Output Formats Tested

| Format | Command | Result |
|--------|---------|--------|
| Terminal | `npx tsx src/cli/main.ts HEAD~1..HEAD` | PASS -- Correct colored output, proper category tags |
| JSON | `npx tsx src/cli/main.ts HEAD~1..HEAD --format json` | PASS -- Valid JSON, correct structure |
| Markdown | `npx tsx src/cli/main.ts HEAD~1..HEAD --format markdown` | PASS -- Valid markdown tables with emoji indicators |

### Change Detection Accuracy
- Detected `addFunction` for 3 new exported functions: `categoryLabel`, `formatDuration`, `truncate`
- Detected `addClass` for new exported class: `Logger`
- All categorized correctly as `feature` (exported additions)

### Edge Cases Tested

| Scenario | Command | Result |
|----------|---------|--------|
| Empty diff (same commit) | `HEAD..HEAD` | PASS -- Empty summary, no crash |
| No staged changes | `--staged` | PASS -- Empty summary, no crash |
| Filter with matches | `--filter breaking,feature` | PASS -- Only matching categories shown |
| Filter with no matches | `--filter breaking` | PASS (after fix) -- Shows "No changes matching filter" |
| Changes-only flag | `--changes-only` | PASS -- Style-only files hidden |
| No arguments | (no args) | PASS -- Error message with exit code 2 |

---

## 3. Bugs Found and Fixed

### Bug #1: Filtered summary shows unfiltered counts
- **Severity:** Medium
- **Description:** When using `--filter`, the summary section in all three formatters (terminal, JSON, markdown) displayed the unfiltered total counts instead of counts reflecting only the filtered categories.
- **Example:** `--filter breaking` on a diff with 4 feature changes showed "Summary: 4 feature" instead of "Summary: no changes"
- **Fix:** Added `computeFilteredSummary()` method to all three formatters that recomputes summary counts based on the active filter.
- **Files changed:** `src/formatter/terminal.ts`, `src/formatter/json.ts`, `src/formatter/markdown.ts`

### Bug #2: Misleading "formatting only" message when filter hides changes
- **Severity:** Low
- **Description:** When `--filter` excluded all changes in a file that had real semantic changes, the formatters displayed "No semantic changes (formatting only)" which was incorrect -- the changes existed but were filtered out.
- **Fix:** Split the empty-changes display into two cases: (1) truly no semantic changes shows "formatting only" message, (2) filtered-out changes shows "No changes matching filter".
- **Files changed:** `src/formatter/terminal.ts`, `src/formatter/markdown.ts`

---

## 4. Cleanup Performed

- Created `.gitignore` (was missing): covers `node_modules/`, `dist/`, `coverage/`, `*.wasm`, `.omc/`
- Created comprehensive `README.md` with usage, flags, examples, architecture overview
- No stale scaffold or placeholder files found

---

## 5. Overall Assessment

**Status: PASS**

SemDiff v0.1.0 is fully functional and ready for use. The core pipeline (Git -> Parser -> Differ -> Categorizer -> Formatter) works correctly end-to-end. All 60 unit and integration tests pass. Type checking is clean.

Two bugs were found in the formatter layer related to `--filter` behavior and fixed. Both were display-only issues that did not affect the correctness of the underlying analysis.

**Strengths:**
- Clean architecture with well-defined interfaces between modules
- Comprehensive test coverage across unit and integration layers
- Tree-sitter WASM integration works reliably
- All three output formats produce correct, well-structured output
- Edge cases (empty diffs, no staged changes, missing args) handled gracefully

**Potential future improvements (not blockers):**
- Add `--output <file>` flag for writing results to a file
- Support additional languages (Go, Rust, Java)
- Add `--verbose` flag for more detailed change descriptions
- Consider adding a `--summary-only` flag for quick overviews
