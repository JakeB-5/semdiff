import chalk, { type ChalkInstance } from 'chalk';
import type { IFormatter, DiffReport, FormatOptions, FileAnalysis, ChangeCategory } from '../types.js';

const CATEGORY_COLORS: Record<ChangeCategory, ChalkInstance> = {
  breaking: chalk.red,
  feature:  chalk.green,
  refactor: chalk.yellow,
  style:    chalk.gray,
  fix:      chalk.blue,
};

export class TerminalFormatter implements IFormatter {
  format(report: DiffReport, options?: FormatOptions): string {
    const lines: string[] = [];

    for (const file of report.files) {
      if (options?.changesOnly && !file.hasSemanticChanges) continue;

      const fileLines = this.formatFile(file, options);
      if (fileLines) lines.push(fileLines);
    }

    lines.push('');
    lines.push(this.formatSummary(report, options));

    return lines.join('\n');
  }

  private formatFile(file: FileAnalysis, options?: FormatOptions): string {
    const lines: string[] = [];
    lines.push(chalk.bold(`\u{1F4E6} ${file.filePath}`));

    const changes = options?.filter
      ? file.changes.filter(c => options.filter!.includes(c.category))
      : file.changes;

    if (!file.hasSemanticChanges) {
      lines.push(chalk.gray('  [style] No semantic changes (formatting only)'));
    } else if (changes.length === 0) {
      lines.push(chalk.gray('  No changes matching filter'));
    } else {
      for (const change of changes) {
        const color = CATEGORY_COLORS[change.category];
        const tag = color(chalk.bold(`[${change.category}]`)).padEnd(20);
        lines.push(`  ${tag} ${change.changeType}: ${change.description}`);
      }
    }

    return lines.join('\n');
  }

  private formatSummary(report: DiffReport, options?: FormatOptions): string {
    const parts: string[] = [];
    const summary = this.computeFilteredSummary(report, options);

    const categories: ChangeCategory[] = ['breaking', 'feature', 'refactor', 'style', 'fix'];
    for (const cat of categories) {
      const count = summary[cat];
      if (count > 0) {
        const color = CATEGORY_COLORS[cat];
        parts.push(color(`${count} ${cat}`));
      }
    }

    return `Summary: ${parts.length > 0 ? parts.join(chalk.white(' | ')) : chalk.gray('no changes')}`;
  }

  private computeFilteredSummary(report: DiffReport, options?: FormatOptions): Record<ChangeCategory, number> {
    if (!options?.filter) return report.summary;
    const summary: Record<ChangeCategory, number> = { breaking: 0, feature: 0, refactor: 0, style: 0, fix: 0 };
    for (const file of report.files) {
      for (const change of file.changes) {
        if (options.filter.includes(change.category)) {
          summary[change.category]++;
        }
      }
    }
    return summary;
  }
}
