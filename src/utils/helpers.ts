// Utility helpers for SemDiff

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

export class Logger {
  private prefix: string;

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  info(msg: string): void {
    console.log(`[${this.prefix}] ${msg}`);
  }

  warn(msg: string): void {
    console.warn(`[${this.prefix}] WARN: ${msg}`);
  }
}
