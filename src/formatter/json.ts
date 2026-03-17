import type { IFormatter, DiffReport, FormatOptions, FileAnalysis, ChangeCategory } from '../types.js';

export class JsonFormatter implements IFormatter {
  format(report: DiffReport, options?: FormatOptions): string {
    const filtered = this.applyFilters(report, options);
    return JSON.stringify(filtered, null, 2);
  }

  private applyFilters(report: DiffReport, options?: FormatOptions): DiffReport {
    if (!options?.filter && !options?.changesOnly) return report;

    const files: FileAnalysis[] = report.files
      .filter(f => !options.changesOnly || f.hasSemanticChanges)
      .map(f => {
        if (!options.filter) return f;
        return {
          ...f,
          changes: f.changes.filter(c => options.filter!.includes(c.category)),
        };
      });

    const summary = options.filter
      ? this.computeFilteredSummary(report, options.filter)
      : report.summary;

    return { ...report, files, summary };
  }

  private computeFilteredSummary(report: DiffReport, filter: ChangeCategory[]): Record<ChangeCategory, number> {
    const summary: Record<ChangeCategory, number> = { breaking: 0, feature: 0, refactor: 0, style: 0, fix: 0 };
    for (const file of report.files) {
      for (const change of file.changes) {
        if (filter.includes(change.category)) {
          summary[change.category]++;
        }
      }
    }
    return summary;
  }
}
