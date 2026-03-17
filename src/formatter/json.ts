import type { IFormatter, DiffReport, FormatOptions, FileAnalysis } from '../types.js';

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

    return { ...report, files };
  }
}
