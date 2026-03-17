import { describe, it, expect } from 'vitest';
import { Differ } from '../../src/differ/index.js';
import { Categorizer } from '../../src/categorizer/index.js';
import type { ASTNode } from '../../src/types.js';

const categorizer = new Categorizer();
const differ = new Differ(categorizer);

function makeNode(overrides: Partial<ASTNode> & { type: string; name: string; text: string }): ASTNode {
  return {
    startPosition: { row: 0, column: 0 },
    endPosition: { row: 5, column: 1 },
    children: [],
    ...overrides,
  };
}

describe('Differ', () => {
  it('should detect added functions', () => {
    const before: ASTNode[] = [];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'newFn', text: 'export function newFn() { return 1; }' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    expect(changes).toHaveLength(1);
    expect(changes[0].changeType).toBe('addFunction');
    expect(changes[0].symbolName).toBe('newFn');
    expect(changes[0].category).toBe('feature');
  });

  it('should detect removed functions', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'oldFn', text: 'export function oldFn() { return 1; }' }),
    ];
    const after: ASTNode[] = [];
    const changes = differ.diff(before, after, 'typescript');
    expect(changes).toHaveLength(1);
    expect(changes[0].changeType).toBe('removeFunction');
    expect(changes[0].symbolName).toBe('oldFn');
    expect(changes[0].category).toBe('breaking');
  });

  it('should detect renamed functions (similar body)', () => {
    const body = '{ return token.length > 0; }';
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'validateSession', text: `export function validateSession(token: string): boolean ${body}` }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'checkToken', text: `export function checkToken(token: string): boolean ${body}` }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const rename = changes.find(c => c.changeType === 'renameFunction');
    expect(rename).toBeDefined();
    expect(rename!.oldName).toBe('validateSession');
    expect(rename!.symbolName).toBe('checkToken');
  });

  it('should detect added parameters', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'handleAuth', text: 'export function handleAuth(ctx: any): void { console.log(ctx); }' }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'handleAuth', text: 'export function handleAuth(ctx: any, verbose: boolean = false): void { if (verbose) console.log(ctx); }' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const addParam = changes.find(c => c.changeType === 'addParam');
    expect(addParam).toBeDefined();
    expect(addParam!.symbolName).toBe('handleAuth');
  });

  it('should detect removed parameters', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'compute', text: 'function compute(x: number, y: number): number { return x + y; }' }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'compute', text: 'function compute(x: number): number { return x; }' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const removeParam = changes.find(c => c.changeType === 'removeParam');
    expect(removeParam).toBeDefined();
  });

  it('should detect renamed parameters', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'handleAuth', text: 'export function handleAuth(ctx: any): void { console.log(ctx); }' }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'handleAuth', text: 'export function handleAuth(context: any): void { console.log(context); }' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const renameParam = changes.find(c => c.changeType === 'renameParam');
    expect(renameParam).toBeDefined();
    expect(renameParam!.oldName).toBe('ctx');
  });

  it('should detect body-only changes', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'internalHelper', text: 'function internalHelper(x: number): number { return x * 2; }' }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'internalHelper', text: 'function internalHelper(x: number): number { return x * 3; }' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    expect(changes).toHaveLength(1);
    expect(changes[0].changeType).toBe('bodyChange');
    expect(changes[0].category).toBe('fix');
  });

  it('should detect formatting-only changes', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'greet', text: 'export function greet( name: string ) {\n  return "Hello, "  +  name\n}' }),
    ];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'greet', text: 'export function greet(name: string) {\n  return "Hello, " + name;\n}' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    expect(changes).toHaveLength(1);
    expect(changes[0].changeType).toBe('formattingChange');
    expect(changes[0].category).toBe('style');
  });

  it('should handle new file (empty before)', () => {
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'fn1', text: 'export function fn1() {}' }),
      makeNode({ type: 'function', name: 'fn2', text: 'function fn2() {}' }),
    ];
    const changes = differ.diff([], after, 'typescript');
    expect(changes).toHaveLength(2);
    expect(changes.every(c => c.changeType === 'addFunction')).toBe(true);
  });

  it('should handle deleted file (empty after)', () => {
    const before: ASTNode[] = [
      makeNode({ type: 'function', name: 'fn1', text: 'export function fn1() {}' }),
    ];
    const changes = differ.diff(before, [], 'typescript');
    expect(changes).toHaveLength(1);
    expect(changes[0].changeType).toBe('removeFunction');
  });

  it('should detect class method additions', () => {
    const before: ASTNode[] = [
      makeNode({
        type: 'class',
        name: 'UserService',
        text: 'export class UserService {}',
        children: [
          makeNode({ type: 'method', name: 'getUser', text: 'getUser(id) { return this.db.find(id); }' }),
        ],
      }),
    ];
    const after: ASTNode[] = [
      makeNode({
        type: 'class',
        name: 'UserService',
        text: 'export class UserService {}',
        children: [
          makeNode({ type: 'method', name: 'getUser', text: 'getUser(id) { return this.db.find(id); }' }),
          makeNode({ type: 'method', name: 'findUsers', text: 'findUsers(query) { return this.db.search(query); }' }),
        ],
      }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const addMethod = changes.find(c => c.changeType === 'addMethod');
    expect(addMethod).toBeDefined();
    expect(addMethod!.symbolName).toBe('findUsers');
  });

  it('should detect class method removals', () => {
    const before: ASTNode[] = [
      makeNode({
        type: 'class',
        name: 'UserService',
        text: 'export class UserService {}',
        children: [
          makeNode({ type: 'method', name: 'getUser', text: 'getUser(id) {}' }),
          makeNode({ type: 'method', name: 'deleteUser', text: 'deleteUser(id) {}' }),
        ],
      }),
    ];
    const after: ASTNode[] = [
      makeNode({
        type: 'class',
        name: 'UserService',
        text: 'export class UserService {}',
        children: [
          makeNode({ type: 'method', name: 'getUser', text: 'getUser(id) {}' }),
        ],
      }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const removeMethod = changes.find(c => c.changeType === 'removeMethod');
    expect(removeMethod).toBeDefined();
    expect(removeMethod!.symbolName).toBe('deleteUser');
    expect(removeMethod!.category).toBe('breaking');
  });

  it('should set isExported correctly for exported symbols', () => {
    const before: ASTNode[] = [];
    const after: ASTNode[] = [
      makeNode({ type: 'function', name: 'pubFn', text: 'export function pubFn() {}' }),
      makeNode({ type: 'function', name: 'privFn', text: 'function privFn() {}' }),
    ];
    const changes = differ.diff(before, after, 'typescript');
    const pub = changes.find(c => c.symbolName === 'pubFn');
    const priv = changes.find(c => c.symbolName === 'privFn');
    expect(pub?.isExported).toBe(true);
    expect(priv?.isExported).toBe(false);
  });
});
