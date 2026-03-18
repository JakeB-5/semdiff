import type { IGitService, GitFileChange, RefRange, SupportedLanguage } from '../types.js';
import { EXTENSION_LANGUAGE_MAP, SemDiffError } from '../types.js';
import simpleGit, { type SimpleGit, type DiffResultTextFile } from 'simple-git';
import path from 'path';

export class GitService implements IGitService {
  private git: SimpleGit;

  constructor(workingDir?: string) {
    this.git = simpleGit(workingDir ?? process.cwd());
  }

  async validateRepository(): Promise<boolean> {
    try {
      await this.git.revparse(['--is-inside-work-tree']);
      return true;
    } catch {
      return false;
    }
  }

  parseRefRange(input: string): RefRange {
    const raw = input;
    if (input.includes('..')) {
      const dotIndex = input.indexOf('..');
      const from = input.slice(0, dotIndex);
      const to = input.slice(dotIndex + 2);
      return { from, to, raw };
    }
    // Single ref like "HEAD~3" means "HEAD~3..HEAD"
    if (input.startsWith('HEAD~')) {
      return { from: input, to: 'HEAD', raw };
    }
    // Single commit hash — compare with its parent
    return { from: `${input}~1`, to: input, raw };
  }

  async getChangedFiles(refRange: RefRange): Promise<GitFileChange[]> {
    let diff;
    try {
      diff = await this.git.diffSummary([refRange.from, refRange.to]);
    } catch (err: any) {
      throw new SemDiffError(
        `Ref not found: ${err?.message ?? err}`,
        'REF_NOT_FOUND',
        err instanceof Error ? err : undefined,
      );
    }

    const results: GitFileChange[] = [];

    for (const file of diff.files) {
      const filePath = file.file;
      const ext = path.extname(filePath);
      if (!EXTENSION_LANGUAGE_MAP[ext]) continue;

      // Determine status
      let status: GitFileChange['status'] = 'modified';
      let oldFilePath: string | undefined;

      // simple-git marks renames with "from => to" in the file name or via rename detection
      const textFile = file as DiffResultTextFile & { binary?: boolean };
      if (textFile.binary) continue;

      // Check for rename via => pattern
      if (filePath.includes('=>')) {
        status = 'renamed';
        const match = filePath.match(/^(.*?)\{(.*?) => (.*?)\}(.*)$/) ||
                      filePath.match(/^(.*?) => (.*)$/);
        if (match) {
          if (match.length === 5) {
            oldFilePath = `${match[1]}${match[2]}${match[4]}`.replace('//', '/');
          } else {
            oldFilePath = match[1];
          }
        }
      }

      // Get before/after content
      let beforeContent = '';
      let afterContent = '';

      try {
        // For renames, fetch before-content from the old path at the from-ref
        const beforePath = (status === 'renamed' && oldFilePath) ? oldFilePath : filePath;
        beforeContent = await this.git.show([`${refRange.from}:${beforePath}`]);
      } catch {
        // File didn't exist before (added)
        if (status !== 'renamed') status = 'added';
      }

      try {
        afterContent = await this.git.show([`${refRange.to}:${filePath}`]);
      } catch {
        // File doesn't exist after (deleted)
        if (status !== 'renamed') status = 'deleted';
      }

      results.push({
        filePath,
        oldFilePath,
        status,
        beforeContent,
        afterContent,
      });
    }

    return results;
  }

  async getStagedChanges(): Promise<GitFileChange[]> {
    let diff;
    try {
      diff = await this.git.diffSummary(['--cached']);
    } catch (err: any) {
      throw new SemDiffError(
        `Failed to get staged changes: ${err?.message ?? err}`,
        'GIT_ERROR',
        err instanceof Error ? err : undefined,
      );
    }

    const results: GitFileChange[] = [];

    for (const file of diff.files) {
      const filePath = file.file;
      const ext = path.extname(filePath);
      if (!EXTENSION_LANGUAGE_MAP[ext]) continue;

      const textFile = file as DiffResultTextFile & { binary?: boolean };
      if (textFile.binary) continue;

      let status: GitFileChange['status'] = 'modified';
      let beforeContent = '';
      let afterContent = '';

      // Before: HEAD version
      try {
        beforeContent = await this.git.show([`HEAD:${filePath}`]);
      } catch {
        status = 'added';
      }

      // After: staged (index) version
      try {
        afterContent = await this.git.show([`:${filePath}`]);
      } catch {
        status = 'deleted';
      }

      results.push({
        filePath,
        status,
        beforeContent,
        afterContent,
      });
    }

    return results;
  }
}
