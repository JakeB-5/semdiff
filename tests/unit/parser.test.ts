import { describe, it, expect, beforeAll } from 'vitest';
import { Parser } from '../../src/parser/index.js';

describe('Parser', () => {
  let parser: Parser;

  beforeAll(async () => {
    parser = new Parser();
    await parser.initialize();
  });

  it('should extract function declarations from TypeScript', async () => {
    const source = `
export function validateSession(token: string): boolean {
  return token.length > 0;
}

function internalHelper(x: number): number {
  return x * 2;
}
`;
    const nodes = await parser.parse(source, 'typescript');
    const names = nodes.map(n => n.name);
    expect(names).toContain('validateSession');
    expect(names).toContain('internalHelper');
    const validateSession = nodes.find(n => n.name === 'validateSession');
    expect(validateSession?.type).toBe('function');
    expect(validateSession?.text).toContain('export');
  });

  it('should extract class declarations with methods from TypeScript', async () => {
    const source = `
export class UserService {
  getUser(id: number) {
    return this.db.find(id);
  }

  deleteUser(id: number) {
    this.db.delete(id);
  }
}
`;
    const nodes = await parser.parse(source, 'typescript');
    const cls = nodes.find(n => n.name === 'UserService');
    expect(cls).toBeDefined();
    expect(cls?.type).toBe('class');
    const methodNames = cls?.children.map(c => c.name) ?? [];
    expect(methodNames).toContain('getUser');
    expect(methodNames).toContain('deleteUser');
  });

  it('should extract import/export statements from TypeScript', async () => {
    const source = `
import { readFile } from 'fs/promises';
import type { Config } from './config.js';

export function doWork(): void {}
`;
    const nodes = await parser.parse(source, 'typescript');
    const imports = nodes.filter(n => n.type === 'import');
    expect(imports.length).toBeGreaterThanOrEqual(1);
    const fns = nodes.filter(n => n.type === 'function');
    expect(fns.find(n => n.name === 'doWork')).toBeDefined();
  });

  it('should extract arrow functions assigned to variables', async () => {
    const source = `
const compute = (x: number) => x * 2;
export const greet = (name: string): string => \`Hello, \${name}\`;
`;
    const nodes = await parser.parse(source, 'typescript');
    const names = nodes.map(n => n.name);
    expect(names).toContain('compute');
    expect(names).toContain('greet');
  });

  it('should extract function definitions from Python', async () => {
    const source = `
def validate_session(token):
    return len(token) > 0

def internal_helper(x):
    return x * 2
`;
    const nodes = await parser.parse(source, 'python');
    const names = nodes.map(n => n.name);
    expect(names).toContain('validate_session');
    expect(names).toContain('internal_helper');
    expect(nodes.find(n => n.name === 'validate_session')?.type).toBe('function');
  });

  it('should extract class definitions with methods from Python', async () => {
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
    expect(cls?.type).toBe('class');
    const methodNames = cls?.children.map(c => c.name) ?? [];
    expect(methodNames).toContain('get_user');
    expect(methodNames).toContain('delete_user');
  });

  it('should extract import statements from Python', async () => {
    const source = `
import os
from pathlib import Path
from typing import Optional, List

def main():
    pass
`;
    const nodes = await parser.parse(source, 'python');
    const imports = nodes.filter(n => n.type === 'import');
    expect(imports.length).toBeGreaterThanOrEqual(2);
  });

  it('should return empty array for empty source', async () => {
    expect(await parser.parse('', 'typescript')).toEqual([]);
    expect(await parser.parse('   ', 'typescript')).toEqual([]);
    expect(await parser.parse('', 'python')).toEqual([]);
  });

  it('should handle source with syntax errors gracefully', async () => {
    const brokenTS = 'function broken( { return ???; }';
    const result = await parser.parse(brokenTS, 'typescript');
    expect(Array.isArray(result)).toBe(true);
    // Should not throw; may return partial results or empty array
  });

  it('should report supportsLanguage correctly', () => {
    expect(parser.supportsLanguage('typescript')).toBe(true);
    expect(parser.supportsLanguage('javascript')).toBe(true);
    expect(parser.supportsLanguage('python')).toBe(true);
  });
});
