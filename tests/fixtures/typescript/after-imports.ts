import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { parse } from 'json5';

export function loadConfig(dir: string): Promise<object> {
  const raw = await readFile(join(dir, 'config.json'), 'utf-8');
  return parse(raw);
}

export function saveConfig(dir: string, config: object): Promise<void> {
  return writeFile(join(dir, 'config.json'), JSON.stringify(config));
}
