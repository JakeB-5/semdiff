import type { IFormatter, DiffReport, FormatOptions, FileAnalysis, ChangeCategory } from '../types.js';

const CATEGORY_EMOJI: Record<ChangeCategory, string> = {
  breaking: '\u{1F534}',
  feature:  '\u{1F7E2}',
  refactor: '\u{1F7E1}',
  style:    '\u26AA',
  fix:      '\u{1F535}',
};

export class MarkdownFormatter implements IFormatter {
  format(report: DiffReport, options?: FormatOptions): string {
    const lines: string[] = [];

    lines.push('# Semantic Diff Report');
    lines.push('');
    lines.push(`**Ref Range:** \`${report.refRange}\``);
    lines.push('');

    for (const file of report.files) {
      if (options?.changesOnly && !file.hasSemanticChanges) continue;

      const section = this.formatFile(file, options);
      if (section) {
        lines.push(section);
        lines.push('');
      }
    }

    lines.push('## Summary');
    lines.push('');
    lines.push(this.formatSummary(report.summary));

    return lines.join('\n');
  }

  private formatFile(file: FileAnalysis, options?: FormatOptions): string {
    const lines: string[] = [];
    lines.push(`## ${file.filePath}`);
    lines.push('');

    const changes = options?.filter
      ? file.changes.filter(c => options.filter!.includes(c.category))
      : file.changes;

    if (changes.length === 0) {
      lines.push('_No semantic changes (formatting only)_');
      return lines.join('\n');
    }

    lines.push('| Category | Change | Description |');
    lines.push('|----------|--------|-------------|');

    for (const change of changes) {
      const emoji = CATEGORY_EMOJI[change.category];
      const cat = `${emoji} ${change.category}`;
      const desc = change.description.replace(/\|/g, '\\|');
      lines.push(`| ${cat} | ${change.changeType} | ${desc} |`);
    }

    return lines.join('\n');
  }

  private formatSummary(summary: Record<ChangeCategory, number>): string {
    const lines: string[] = [];
    lines.push('| Category | Count |');
    lines.push('|----------|-------|');

    const categories: ChangeCategory[] = ['breaking', 'feature', 'refactor', 'style', 'fix'];
    let total = 0;

    for (const cat of categories) {
      const count = summary[cat];
      total += count;
      const label = cat.charAt(0).toUpperCase() + cat.slice(1);
      lines.push(`| ${label} | ${count} |`);
    }

    lines.push(`| **Total** | **${total}** |`);

    return lines.join('\n');
  }
}
