import type { IFormatter, OutputFormat } from '../types.js';
import { TerminalFormatter } from './terminal.js';
import { JsonFormatter } from './json.js';
import { MarkdownFormatter } from './markdown.js';

export function createFormatter(format: OutputFormat): IFormatter {
  switch (format) {
    case 'terminal': return new TerminalFormatter();
    case 'json':     return new JsonFormatter();
    case 'markdown': return new MarkdownFormatter();
  }
}
