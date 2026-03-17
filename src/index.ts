import type { IPipeline, CLIOptions, DiffReport, FileAnalysis, ChangeSummary, GitFileChange } from './types.js';
import { EXTENSION_LANGUAGE_MAP, SemDiffError } from './types.js';
import { GitService } from './git/index.js';
import { Parser } from './parser/index.js';
import { Differ } from './differ/index.js';
import { Categorizer } from './categorizer/index.js';
import path from 'path';

export class Pipeline implements IPipeline {
  private git: GitService;
  private parser: Parser;
  private differ: Differ;

  constructor() {
    this.git = new GitService();
    this.parser = new Parser();
    const categorizer = new Categorizer();
    this.differ = new Differ(categorizer);
  }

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

  private async analyzeFile(file: GitFileChange): Promise<FileAnalysis | null> {
    const ext = path.extname(file.filePath);
    const language = EXTENSION_LANGUAGE_MAP[ext];
    if (!language) return null;

    const before = file.beforeContent
      ? await this.parser.parse(file.beforeContent, language)
      : [];
    const after = file.afterContent
      ? await this.parser.parse(file.afterContent, language)
      : [];

    const changes = this.differ.diff(before, after, language);

    return {
      filePath: file.filePath,
      language,
      changes,
      hasSemanticChanges: changes.some(c => c.category !== 'style'),
    };
  }

  private computeSummary(files: FileAnalysis[]): ChangeSummary {
    const summary: ChangeSummary = { breaking: 0, feature: 0, refactor: 0, style: 0, fix: 0 };
    for (const file of files) {
      for (const change of file.changes) {
        summary[change.category]++;
      }
    }
    return summary;
  }
}
