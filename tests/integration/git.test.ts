import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { GitService } from '../../src/git/index.js';
import { SemDiffError } from '../../src/types.js';
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import simpleGit from 'simple-git';

describe('GitService', () => {
  let tmpDir: string;
  let gitService: GitService;

  beforeAll(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'semdiff-test-'));
    const git = simpleGit(tmpDir);

    await git.init();
    await git.addConfig('user.email', 'test@test.com');
    await git.addConfig('user.name', 'Test');

    // Initial commit with a TypeScript file and an unsupported file
    await writeFile(join(tmpDir, 'index.ts'), 'export function hello() { return "hello"; }\n');
    await writeFile(join(tmpDir, 'readme.md'), '# readme\n');
    await git.add('.');
    await git.commit('initial commit');

    // Second commit modifying the TS file and adding a new one
    await writeFile(join(tmpDir, 'index.ts'), 'export function hello() { return "world"; }\nexport function bye() { return "bye"; }\n');
    await writeFile(join(tmpDir, 'utils.ts'), 'export const PI = 3.14;\n');
    await git.add('.');
    await git.commit('second commit');

    gitService = new GitService(tmpDir);
  });

  afterAll(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('should validate a Git repository', async () => {
    const result = await gitService.validateRepository();
    expect(result).toBe(true);
  });

  it('should reject a non-Git directory', async () => {
    const nonRepo = new GitService(tmpdir());
    const result = await nonRepo.validateRepository();
    expect(result).toBe(false);
  });

  it('should parse ref range with .. notation', () => {
    const range = gitService.parseRefRange('HEAD~1..HEAD');
    expect(range.from).toBe('HEAD~1');
    expect(range.to).toBe('HEAD');
    expect(range.raw).toBe('HEAD~1..HEAD');
  });

  it('should parse single ref (HEAD~N)', () => {
    const range = gitService.parseRefRange('HEAD~3');
    expect(range.from).toBe('HEAD~3');
    expect(range.to).toBe('HEAD');
    expect(range.raw).toBe('HEAD~3');
  });

  it('should parse single commit hash', () => {
    const range = gitService.parseRefRange('abc1234');
    expect(range.from).toBe('abc1234~1');
    expect(range.to).toBe('abc1234');
    expect(range.raw).toBe('abc1234');
  });

  it('should parse branch..branch notation', () => {
    const range = gitService.parseRefRange('main..feature');
    expect(range.from).toBe('main');
    expect(range.to).toBe('feature');
    expect(range.raw).toBe('main..feature');
  });

  it('should get changed files between two refs', async () => {
    const range = gitService.parseRefRange('HEAD~1..HEAD');
    const files = await gitService.getChangedFiles(range);
    // Should include index.ts and utils.ts (both .ts), not readme.md
    const paths = files.map(f => f.filePath);
    expect(paths).toContain('index.ts');
    expect(paths).toContain('utils.ts');
    expect(paths).not.toContain('readme.md');
  });

  it('should get before and after content correctly', async () => {
    const range = gitService.parseRefRange('HEAD~1..HEAD');
    const files = await gitService.getChangedFiles(range);
    const indexFile = files.find(f => f.filePath === 'index.ts');
    expect(indexFile).toBeDefined();
    expect(indexFile!.beforeContent).toContain('hello');
    expect(indexFile!.afterContent).toContain('bye');
  });

  it('should detect file status (added/deleted/modified)', async () => {
    const range = gitService.parseRefRange('HEAD~1..HEAD');
    const files = await gitService.getChangedFiles(range);
    const indexFile = files.find(f => f.filePath === 'index.ts');
    const utilsFile = files.find(f => f.filePath === 'utils.ts');
    expect(indexFile!.status).toBe('modified');
    expect(utilsFile!.status).toBe('added');
  });

  it('should filter to supported file extensions only', async () => {
    const range = gitService.parseRefRange('HEAD~1..HEAD');
    const files = await gitService.getChangedFiles(range);
    for (const file of files) {
      const ext = file.filePath.split('.').pop();
      expect(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py']).toContain(ext);
    }
  });

  it('should throw SemDiffError for invalid ref', async () => {
    const range = { from: 'nonexistent-ref-abc', to: 'HEAD', raw: 'nonexistent-ref-abc..HEAD' };
    await expect(gitService.getChangedFiles(range)).rejects.toThrow(SemDiffError);
  });

  it('should get staged changes', async () => {
    // Create a staged change
    const stageDir = await mkdtemp(join(tmpdir(), 'semdiff-staged-'));
    try {
      const git = simpleGit(stageDir);
      await git.init();
      await git.addConfig('user.email', 'test@test.com');
      await git.addConfig('user.name', 'Test');

      await writeFile(join(stageDir, 'app.ts'), 'export const x = 1;\n');
      await git.add('.');
      await git.commit('initial');

      await writeFile(join(stageDir, 'app.ts'), 'export const x = 2;\n');
      await git.add('app.ts');

      const stagedService = new GitService(stageDir);
      const staged = await stagedService.getStagedChanges();
      expect(staged.length).toBeGreaterThan(0);
      expect(staged[0].filePath).toBe('app.ts');
      expect(staged[0].afterContent).toContain('x = 2');
    } finally {
      await rm(stageDir, { recursive: true, force: true });
    }
  });
});
