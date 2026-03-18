import { describe, it, expect, beforeAll } from 'vitest';
import { Parser } from '../../src/parser/index.js';

// Test node-extractor.ts indirectly through Parser since extractNodes
// requires a live Tree-sitter rootNode from parsed source.

describe('NodeExtractor (via Parser)', () => {
  let parser: Parser;

  beforeAll(async () => {
    parser = new Parser();
    await parser.initialize();
  });

  // ─── TypeScript: function extraction ────────────────────────────────────────

  it('should extract exported function declaration', async () => {
    const nodes = await parser.parse(
      'export function greet(name: string): string { return `Hello ${name}`; }',
      'typescript',
    );
    const fn = nodes.find(n => n.name === 'greet');
    expect(fn).toBeDefined();
    expect(fn!.type).toBe('function');
    expect(fn!.text).toContain('export');
  });

  it('should extract non-exported function declaration', async () => {
    const nodes = await parser.parse(
      'function helper(x: number): number { return x * 2; }',
      'typescript',
    );
    const fn = nodes.find(n => n.name === 'helper');
    expect(fn).toBeDefined();
    expect(fn!.type).toBe('function');
    expect(fn!.text).not.toContain('export');
  });

  it('should extract arrow function assigned to const', async () => {
    const nodes = await parser.parse(
      'const compute = (x: number) => x * 2;',
      'typescript',
    );
    const fn = nodes.find(n => n.name === 'compute');
    expect(fn).toBeDefined();
    expect(fn!.type).toBe('function');
  });

  it('should extract exported arrow function', async () => {
    const nodes = await parser.parse(
      'export const greet = (name: string): string => `Hello ${name}`;',
      'typescript',
    );
    const fn = nodes.find(n => n.name === 'greet');
    expect(fn).toBeDefined();
    expect(fn!.type).toBe('function');
    expect(fn!.text).toContain('export');
  });

  // ─── TypeScript: class extraction ────────────────────────────────────────────

  it('should extract class with methods', async () => {
    const source = `
export class UserService {
  getUser(id: string) { return id; }
  deleteUser(id: string) { return id; }
}`;
    const nodes = await parser.parse(source, 'typescript');
    const cls = nodes.find(n => n.name === 'UserService');
    expect(cls).toBeDefined();
    expect(cls!.type).toBe('class');
    const methods = cls!.children.map(c => c.name);
    expect(methods).toContain('getUser');
    expect(methods).toContain('deleteUser');
  });

  it('should set method type to "method" for class children', async () => {
    const source = `
class Foo {
  bar() { return 1; }
}`;
    const nodes = await parser.parse(source, 'typescript');
    const cls = nodes.find(n => n.name === 'Foo');
    expect(cls!.children[0].type).toBe('method');
  });

  // ─── TypeScript: interface extraction ────────────────────────────────────────

  it('should extract interface with properties', async () => {
    const source = `
export interface UserConfig {
  name: string;
  email: string;
}`;
    const nodes = await parser.parse(source, 'typescript');
    const iface = nodes.find(n => n.name === 'UserConfig');
    expect(iface).toBeDefined();
    expect(iface!.type).toBe('interface');
    const props = iface!.children.map(c => c.name);
    expect(props).toContain('name');
    expect(props).toContain('email');
  });

  // ─── TypeScript: import/export extraction ────────────────────────────────────

  it('should extract import statement', async () => {
    const nodes = await parser.parse(
      "import { readFile } from 'fs/promises';",
      'typescript',
    );
    const imp = nodes.find(n => n.type === 'import');
    expect(imp).toBeDefined();
    expect(imp!.text).toContain('readFile');
  });

  it('should extract multiple import statements', async () => {
    const source = `
import { readFile } from 'fs/promises';
import path from 'path';
`;
    const nodes = await parser.parse(source, 'typescript');
    const imports = nodes.filter(n => n.type === 'import');
    expect(imports.length).toBeGreaterThanOrEqual(2);
  });

  it('should extract re-export clause as export node', async () => {
    const nodes = await parser.parse(
      "export { foo, bar } from './module.js';",
      'typescript',
    );
    const exp = nodes.find(n => n.type === 'export');
    expect(exp).toBeDefined();
  });

  // ─── TypeScript: variable declarations ───────────────────────────────────────

  it('should extract plain variable declaration', async () => {
    const nodes = await parser.parse(
      'const MAX_RETRIES = 3;',
      'typescript',
    );
    const v = nodes.find(n => n.name === 'MAX_RETRIES');
    expect(v).toBeDefined();
    expect(v!.type).toBe('variable');
  });

  // ─── Edge cases ───────────────────────────────────────────────────────────────

  it('should return empty array for empty source', async () => {
    expect(await parser.parse('', 'typescript')).toEqual([]);
    expect(await parser.parse('   ', 'typescript')).toEqual([]);
  });

  it('should not throw on syntax errors', async () => {
    const result = await parser.parse('function broken( { return ???; }', 'typescript');
    expect(Array.isArray(result)).toBe(true);
  });

  it('should handle export default declaration', async () => {
    const nodes = await parser.parse(
      'export default function main() { return 0; }',
      'typescript',
    );
    // Either extracted as function 'main' or export 'default'
    expect(nodes.length).toBeGreaterThan(0);
  });

  // ─── Python: function extraction ─────────────────────────────────────────────

  it('should extract Python function definitions', async () => {
    const source = `
def validate_token(token: str) -> bool:
    return len(token) > 0

def _internal_helper(x: int) -> int:
    return x * 2
`;
    const nodes = await parser.parse(source, 'python');
    const names = nodes.map(n => n.name);
    expect(names).toContain('validate_token');
    expect(names).toContain('_internal_helper');
    expect(nodes.find(n => n.name === 'validate_token')!.type).toBe('function');
  });

  // ─── Python: class extraction ────────────────────────────────────────────────

  it('should extract Python class with methods', async () => {
    const source = `
class UserService:
    def __init__(self, db):
        self.db = db

    def get_user(self, user_id: int):
        return self.db.find(user_id)

    def delete_user(self, user_id: int):
        self.db.delete(user_id)
`;
    const nodes = await parser.parse(source, 'python');
    const cls = nodes.find(n => n.name === 'UserService');
    expect(cls).toBeDefined();
    expect(cls!.type).toBe('class');
    const methods = cls!.children.map(c => c.name);
    expect(methods).toContain('get_user');
    expect(methods).toContain('delete_user');
  });

  // ─── Python: import extraction ───────────────────────────────────────────────

  it('should extract Python import statements', async () => {
    const source = `
import os
from pathlib import Path
from typing import Optional
`;
    const nodes = await parser.parse(source, 'python');
    const imports = nodes.filter(n => n.type === 'import');
    expect(imports.length).toBeGreaterThanOrEqual(2);
  });

  it('should extract Python from-import statement', async () => {
    const nodes = await parser.parse(
      'from pathlib import Path',
      'python',
    );
    const imp = nodes.find(n => n.type === 'import');
    expect(imp).toBeDefined();
    expect(imp!.text).toContain('pathlib');
  });
});
