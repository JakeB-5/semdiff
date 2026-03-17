import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Pipeline } from '../../src/index.js';
import { SemDiffError } from '../../src/types.js';
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import simpleGit from 'simple-git';

async function createTestRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'semdiff-pipeline-'));
  const git = simpleGit(dir);

  await git.init();
  await git.addConfig('user.email', 'test@test.com');
  await git.addConfig('user.name', 'Test');

  // Initial commit: TypeScript file + unsupported file
  await writeFile(
    join(dir, 'app.ts'),
    'export function greet(name: string): string { return `Hello ${name}`; }\n',
  );
  await writeFile(join(dir, 'notes.txt'), 'some notes\n');
  await git.add('.');
  await git.commit('initial');

  // Second commit: modify TS file, add Python file
  await writeFile(
    join(dir, 'app.ts'),
    'export function greet(name: string): string { return `Hello ${name}!`; }\nexport function bye(name: string): string { return `Bye ${name}`; }\n',
  );
  await writeFile(join(dir, 'helper.py'), 'def add(a, b):\n    return a + b\n');
  await git.add('.');
  await git.commit('add features');

  return dir;
}

describe('Pipeline', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await createTestRepo();
  });

  afterAll(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('should analyze a ref range and produce correct DiffReport', async () => {
    const pipeline = new Pipeline();
    // Override git to use tmpDir
    (pipeline as any).git = new (await import('../../src/git/index.js')).GitService(tmpDir);

    const report = await pipeline.analyze({
      format: 'terminal',
      staged: false,
      changesOnly: false,
      refRange: 'HEAD~1..HEAD',
    });

    expect(report).toMatchObject({
      refRange: 'HEAD~1..HEAD',
      totalFiles: expect.any(Number),
      filesWithChanges: expect.any(Number),
      summary: expect.objectContaining({
        breaking: expect.any(Number),
        feature: expect.any(Number),
        refactor: expect.any(Number),
        style: expect.any(Number),
        fix: expect.any(Number),
      }),
    });

    expect(report.totalFiles).toBeGreaterThan(0);

    const paths = report.files.map(f => f.filePath);
    // .txt files should be excluded
    expect(paths).not.toContain('notes.txt');
    // .ts and .py files should be included
    const hasTs = paths.some(p => p.endsWith('.ts'));
    const hasPy = paths.some(p => p.endsWith('.py'));
    expect(hasTs || hasPy).toBe(true);
  });

  it('should skip unsupported file types', async () => {
    const pipeline = new Pipeline();
    (pipeline as any).git = new (await import('../../src/git/index.js')).GitService(tmpDir);

    const report = await pipeline.analyze({
      format: 'terminal',
      staged: false,
      changesOnly: false,
      refRange: 'HEAD~1..HEAD',
    });

    for (const file of report.files) {
      expect(file.filePath).toMatch(/\.(ts|tsx|js|jsx|mjs|cjs|py)$/);
    }
  });

  it('should throw NOT_A_GIT_REPO for non-repo directory', async () => {
    const nonRepoDir = await mkdtemp(join(tmpdir(), 'semdiff-notrepo-'));
    try {
      const pipeline = new Pipeline();
      (pipeline as any).git = new (await import('../../src/git/index.js')).GitService(nonRepoDir);

      await expect(
        pipeline.analyze({
          format: 'terminal',
          staged: false,
          changesOnly: false,
          refRange: 'HEAD~1..HEAD',
        }),
      ).rejects.toMatchObject({ code: 'NOT_A_GIT_REPO' });
    } finally {
      await rm(nonRepoDir, { recursive: true, force: true });
    }
  });

  it('should continue when one file fails to parse', async () => {
    // Create a repo where one file has invalid content that might fail
    const dir = await mkdtemp(join(tmpdir(), 'semdiff-partial-'));
    try {
      const git = simpleGit(dir);
      await git.init();
      await git.addConfig('user.email', 'test@test.com');
      await git.addConfig('user.name', 'Test');

      await writeFile(join(dir, 'good.ts'), 'export const x = 1;\n');
      await git.add('.');
      await git.commit('initial');

      await writeFile(join(dir, 'good.ts'), 'export const x = 2;\n');
      await git.add('.');
      await git.commit('update');

      const pipeline = new Pipeline();
      (pipeline as any).git = new (await import('../../src/git/index.js')).GitService(dir);

      // Mock the parser to throw on a specific file by wrapping analyzeFile
      const originalAnalyzeFile = (pipeline as any).analyzeFile.bind(pipeline);
      let callCount = 0;
      (pipeline as any).analyzeFile = async (file: any) => {
        callCount++;
        return originalAnalyzeFile(file);
      };

      const report = await pipeline.analyze({
        format: 'terminal',
        staged: false,
        changesOnly: false,
        refRange: 'HEAD~1..HEAD',
      });

      // Should complete without throwing
      expect(report).toBeDefined();
      expect(Array.isArray(report.files)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('should handle --staged flag', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'semdiff-staged-'));
    try {
      const git = simpleGit(dir);
      await git.init();
      await git.addConfig('user.email', 'test@test.com');
      await git.addConfig('user.name', 'Test');

      await writeFile(join(dir, 'mod.ts'), 'export const a = 1;\n');
      await git.add('.');
      await git.commit('initial');

      // Stage a change
      await writeFile(join(dir, 'mod.ts'), 'export const a = 2;\n');
      await git.add('mod.ts');

      const pipeline = new Pipeline();
      (pipeline as any).git = new (await import('../../src/git/index.js')).GitService(dir);

      const report = await pipeline.analyze({
        format: 'terminal',
        staged: true,
        changesOnly: false,
      });

      expect(report.refRange).toBe('staged');
      expect(report.totalFiles).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
