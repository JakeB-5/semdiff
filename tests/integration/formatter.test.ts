import { describe, it, expect } from 'vitest';
import { TerminalFormatter } from '../../src/formatter/terminal.js';
import { JsonFormatter } from '../../src/formatter/json.js';
import { MarkdownFormatter } from '../../src/formatter/markdown.js';
import type { DiffReport } from '../../src/types.js';

// Hardcoded test report — independent of Builder A's output
const sampleReport: DiffReport = {
  refRange: 'HEAD~1..HEAD',
  totalFiles: 2,
  filesWithChanges: 1,
  summary: { breaking: 1, feature: 2, refactor: 1, style: 1, fix: 0 },
  files: [
    {
      filePath: 'src/auth/middleware.ts',
      language: 'typescript',
      hasSemanticChanges: true,
      changes: [
        {
          changeType: 'removeFunction',
          category: 'breaking',
          symbolName: 'validateSession',
          description: "removed function `validateSession` (was exported)",
          location: { row: 10, column: 0 },
          isExported: true,
        },
        {
          changeType: 'addFunction',
          category: 'feature',
          symbolName: 'authenticateRequest',
          description: "added function `authenticateRequest` (exported)",
          location: { row: 15, column: 0 },
          isExported: true,
        },
        {
          changeType: 'renameParam',
          category: 'refactor',
          symbolName: 'handleAuth',
          description: "parameter `ctx` renamed to `context`",
          location: { row: 20, column: 2 },
          oldName: 'ctx',
        },
        {
          changeType: 'addFunction',
          category: 'feature',
          symbolName: 'refreshToken',
          description: "added function `refreshToken`",
          location: { row: 30, column: 0 },
        },
      ],
    },
    {
      filePath: 'src/utils/helpers.ts',
      language: 'typescript',
      hasSemanticChanges: false,
      changes: [
        {
          changeType: 'formattingChange',
          category: 'style',
          symbolName: '',
          description: 'formatting only',
          location: { row: 0, column: 0 },
        },
      ],
    },
  ],
};

describe('TerminalFormatter', () => {
  const fmt = new TerminalFormatter();

  it('should format a report with multiple files and categories', () => {
    const output = fmt.format(sampleReport);
    expect(output).toContain('src/auth/middleware.ts');
    expect(output).toContain('src/utils/helpers.ts');
    expect(output).toContain('removeFunction');
    expect(output).toContain('addFunction');
  });

  it('should handle files with no semantic changes', () => {
    const output = fmt.format(sampleReport);
    expect(output).toContain('No semantic changes');
  });

  it('should filter by category', () => {
    const output = fmt.format(sampleReport, { filter: ['breaking'] });
    expect(output).toContain('removeFunction');
    expect(output).not.toContain('renameParam');
    expect(output).not.toContain('refreshToken');
  });

  it('should hide unchanged files when changesOnly is true', () => {
    const output = fmt.format(sampleReport, { changesOnly: true });
    expect(output).toContain('src/auth/middleware.ts');
    expect(output).not.toContain('src/utils/helpers.ts');
  });

  it('should show summary counts', () => {
    const output = fmt.format(sampleReport);
    expect(output).toContain('Summary:');
    expect(output).toContain('1');
    expect(output).toContain('2');
  });
});

describe('JsonFormatter', () => {
  const fmt = new JsonFormatter();

  it('should produce valid JSON', () => {
    const output = fmt.format(sampleReport);
    expect(() => JSON.parse(output)).not.toThrow();
  });

  it('should include all report fields', () => {
    const output = fmt.format(sampleReport);
    const parsed = JSON.parse(output);
    expect(parsed).toHaveProperty('refRange', 'HEAD~1..HEAD');
    expect(parsed).toHaveProperty('totalFiles', 2);
    expect(parsed).toHaveProperty('filesWithChanges', 1);
    expect(parsed).toHaveProperty('summary');
    expect(parsed).toHaveProperty('files');
    expect(parsed.files).toHaveLength(2);
  });

  it('should apply filters', () => {
    const output = fmt.format(sampleReport, { filter: ['breaking'], changesOnly: true });
    const parsed = JSON.parse(output);
    // changesOnly removes helpers.ts (no semantic changes)
    expect(parsed.files).toHaveLength(1);
    // filter keeps only breaking changes
    expect(parsed.files[0].changes).toHaveLength(1);
    expect(parsed.files[0].changes[0].category).toBe('breaking');
  });
});

describe('MarkdownFormatter', () => {
  const fmt = new MarkdownFormatter();

  it('should produce valid markdown with tables', () => {
    const output = fmt.format(sampleReport);
    expect(output).toContain('# Semantic Diff Report');
    expect(output).toContain('## src/auth/middleware.ts');
    expect(output).toContain('| Category | Change | Description |');
    expect(output).toContain('|----------|--------|-------------|');
  });

  it('should include summary table', () => {
    const output = fmt.format(sampleReport);
    expect(output).toContain('## Summary');
    expect(output).toContain('| Category | Count |');
    expect(output).toContain('| **Total**');
    expect(output).toContain('Breaking');
    expect(output).toContain('Feature');
  });

  it('should apply filters', () => {
    const output = fmt.format(sampleReport, { filter: ['feature'] });
    expect(output).toContain('addFunction');
    expect(output).not.toContain('removeFunction');
    expect(output).not.toContain('renameParam');
  });
});
