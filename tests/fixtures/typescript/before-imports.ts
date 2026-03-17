import { readFile } from 'fs/promises';
import path from 'path';

export function loadConfig(dir: string): Promise<string> {
  return readFile(path.join(dir, 'config.json'), 'utf-8');
}
