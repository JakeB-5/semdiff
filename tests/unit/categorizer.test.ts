import { describe, it, expect } from 'vitest';
import { Categorizer } from '../../src/categorizer/index.js';

describe('Categorizer', () => {
  const categorizer = new Categorizer();

  it('should categorize removed exported function as breaking', () => {
    expect(categorizer.categorize({
      changeType: 'removeFunction',
      symbolName: 'validateSession',
      description: "Removed function 'validateSession'",
      location: { row: 0, column: 0 },
      isExported: true,
    })).toBe('breaking');
  });

  it('should categorize removed non-exported function as refactor', () => {
    expect(categorizer.categorize({
      changeType: 'removeFunction',
      symbolName: 'internalHelper',
      description: "Removed function 'internalHelper'",
      location: { row: 0, column: 0 },
      isExported: false,
    })).toBe('refactor');
  });

  it('should categorize added exported function as feature', () => {
    expect(categorizer.categorize({
      changeType: 'addFunction',
      symbolName: 'authenticateRequest',
      description: "Added function 'authenticateRequest'",
      location: { row: 0, column: 0 },
      isExported: true,
    })).toBe('feature');
  });

  it('should categorize added non-exported function as refactor', () => {
    expect(categorizer.categorize({
      changeType: 'addFunction',
      symbolName: 'privateUtil',
      description: "Added function 'privateUtil'",
      location: { row: 0, column: 0 },
      isExported: false,
    })).toBe('refactor');
  });

  it('should categorize parameter rename as refactor', () => {
    expect(categorizer.categorize({
      changeType: 'renameParam',
      symbolName: 'handleAuth',
      description: "Renamed parameter 'ctx' to 'context' in 'handleAuth'",
      location: { row: 0, column: 0 },
      oldName: 'ctx',
      isExported: true,
    })).toBe('refactor');
  });

  it('should categorize body change as fix', () => {
    expect(categorizer.categorize({
      changeType: 'bodyChange',
      symbolName: 'internalHelper',
      description: "Body of 'internalHelper' changed",
      location: { row: 0, column: 0 },
      isExported: false,
    })).toBe('fix');
  });

  it('should categorize formatting change as style', () => {
    expect(categorizer.categorize({
      changeType: 'formattingChange',
      symbolName: 'greet',
      description: "Formatting-only change in 'greet'",
      location: { row: 0, column: 0 },
      isExported: true,
    })).toBe('style');
  });

  it('should categorize removed export as breaking', () => {
    expect(categorizer.categorize({
      changeType: 'removeExport',
      symbolName: 'MyClass',
      description: "Removed export 'MyClass'",
      location: { row: 0, column: 0 },
    })).toBe('breaking');
  });

  it('should categorize added export as feature', () => {
    expect(categorizer.categorize({
      changeType: 'addExport',
      symbolName: 'NewHelper',
      description: "Added export 'NewHelper'",
      location: { row: 0, column: 0 },
    })).toBe('feature');
  });
});
