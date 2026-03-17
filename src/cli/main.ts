import { Command } from 'commander';
import type { CLIOptions, OutputFormat, ChangeCategory } from '../types.js';
import { SemDiffError } from '../types.js';

const program = new Command();

program
  .name('semdiff')
  .description('Semantic Git diff analyzer \u2014 understand what actually changed')
  .version('0.1.0')
  .argument('[ref-range]', 'Git ref range (e.g., HEAD~1..HEAD)')
  .option('-f, --format <format>', 'Output format: terminal, json, markdown', 'terminal')
  .option('--filter <categories>', 'Filter by categories (comma-separated)', '')
  .option('--staged', 'Analyze staged changes', false)
  .option('--changes-only', 'Hide files with no semantic changes', false)
  .action(async (refRange: string | undefined, opts: any) => {
    await run(refRange, opts);
  });

async function run(refRange: string | undefined, opts: any): Promise<void> {
  const options: CLIOptions = {
    format: validateFormat(opts.format),
    filter: opts.filter ? parseFilter(opts.filter) : undefined,
    staged: opts.staged,
    changesOnly: opts.changesOnly,
    refRange,
  };

  if (!options.refRange && !options.staged) {
    console.error('Error: Please provide a ref range (e.g., HEAD~1..HEAD) or use --staged');
    process.exit(2);
  }

  try {
    const { Pipeline } = await import('../index.js');
    const pipeline = new Pipeline();
    const report = await pipeline.analyze(options);

    const { createFormatter } = await import('../formatter/index.js');
    const formatter = createFormatter(options.format);
    const output = formatter.format(report, {
      filter: options.filter,
      changesOnly: options.changesOnly,
    });

    console.log(output);
  } catch (err) {
    if (err instanceof SemDiffError) {
      console.error(`Error [${err.code}]: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}

function validateFormat(format: string): OutputFormat {
  if (!['terminal', 'json', 'markdown'].includes(format)) {
    console.error(`Invalid format: ${format}. Use: terminal, json, markdown`);
    process.exit(2);
  }
  return format as OutputFormat;
}

function parseFilter(filter: string): ChangeCategory[] {
  const valid: ChangeCategory[] = ['breaking', 'feature', 'refactor', 'style', 'fix'];
  const categories = filter.split(',').map(s => s.trim()) as ChangeCategory[];
  for (const cat of categories) {
    if (!valid.includes(cat)) {
      console.error(`Invalid category: ${cat}. Use: ${valid.join(', ')}`);
      process.exit(2);
    }
  }
  return categories;
}

program.parse();
