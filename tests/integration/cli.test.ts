import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile, exec } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..', '..');
const CLI_ENTRY = join(PROJECT_ROOT, 'src', 'cli', 'main.ts');
// Use absolute path to tsx so it's resolvable from any cwd (including temp git repos)
const TSX_LOADER = join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'esm', 'index.cjs');

// Run CLI via tsx (dev runner) since tests run without a build step
async function runCLI(
  args: string[],
  cwd?: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      'node',
      ['--import', TSX_LOADER, CLI_ENTRY, ...args],
      {
        cwd: cwd ?? PROJECT_ROOT,
        env: {
          ...process.env,
          // Ensure node_modules are resolvable when cwd is a temp dir
          NODE_PATH: join(PROJECT_ROOT, 'node_modules'),
        },
      },
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
      exitCode: err.code ?? 1,
    };
  }
}

describe('CLI integration tests', () => {
  // ─── Argument validation ────────────────────────────────────────────────────

  it('should exit with code 2 and show error when no arguments provided', async () => {
    const result = await runCLI([]);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/ref range|staged/i);
  });

  it('should show help text with --help', async () => {
    const result = await runCLI(['--help']);
    // commander exits 0 for --help
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/semdiff/i);
    expect(result.stdout).toMatch(/ref-range|format|filter/i);
  });

  it('should show version with --version', async () => {
    const result = await runCLI(['--version']);
    expect(result.exitCode).toBe(0);
    expect(result.stdout.trim()).toMatch(/\d+\.\d+\.\d+/);
  });

  it('should exit with code 2 for invalid --format', async () => {
    const result = await runCLI(['HEAD~1..HEAD', '--format', 'xml']);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/invalid format/i);
  });

  it('should exit with code 2 for invalid --filter category', async () => {
    const result = await runCLI(['HEAD~1..HEAD', '--filter', 'unknown']);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/invalid category/i);
  });

  // ─── Valid execution with a real temp git repo ───────────────────────────────

  describe('with a real git repository', () => {
    let repoDir: string;

    beforeAll(async () => {
      // Create a temp directory and initialize a git repo with two commits
      repoDir = await mkdtemp(join(tmpdir(), 'semdiff-test-'));

      await execAsync('git init', { cwd: repoDir });
      await execAsync('git config user.email "test@test.com"', { cwd: repoDir });
      await execAsync('git config user.name "Test"', { cwd: repoDir });

      // First commit: a simple TypeScript file
      await writeFile(
        join(repoDir, 'index.ts'),
        'export function hello(name: string): string {\n  return `Hello ${name}`;\n}\n',
      );
      await execAsync('git add index.ts', { cwd: repoDir });
      await execAsync('git commit -m "initial"', { cwd: repoDir });

      // Second commit: add a function
      await writeFile(
        join(repoDir, 'index.ts'),
        'export function hello(name: string): string {\n  return `Hello ${name}`;\n}\n\nexport function bye(name: string): string {\n  return `Bye ${name}`;\n}\n',
      );
      await execAsync('git add index.ts', { cwd: repoDir });
      await execAsync('git commit -m "add bye"', { cwd: repoDir });
    });

    afterAll(async () => {
      if (repoDir) {
        await rm(repoDir, { recursive: true, force: true });
      }
    });

    it('should produce output for a valid ref range', { timeout: 90000 }, async () => {
      const result = await runCLI(['HEAD~1..HEAD'], repoDir);
      // Should not crash; either outputs analysis or a meaningful message
      expect(result.exitCode).toBe(0);
      expect(result.stdout.length).toBeGreaterThan(0);
    });

    it('should produce JSON output with --format json', { timeout: 90000 }, async () => {
      const result = await runCLI(['HEAD~1..HEAD', '--format', 'json'], repoDir);
      expect(result.exitCode).toBe(0);
      const parsed = JSON.parse(result.stdout);
      expect(parsed).toHaveProperty('refRange');
      expect(parsed).toHaveProperty('files');
      expect(parsed).toHaveProperty('summary');
    });

    it('should accept valid --filter categories', { timeout: 90000 }, async () => {
      const result = await runCLI(
        ['HEAD~1..HEAD', '--filter', 'breaking,feature'],
        repoDir,
      );
      expect(result.exitCode).toBe(0);
    });
  });
});
