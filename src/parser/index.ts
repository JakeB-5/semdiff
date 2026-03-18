// Parser Module — loads web-tree-sitter WASM grammars and parses source into ASTNode[]

import { createRequire } from 'module';
import type { IParser, ASTNode, SupportedLanguage } from '../types.js';
import { extractNodes } from './node-extractor.js';

const require = createRequire(import.meta.url);

// Map javascript to the typescript grammar (handles both)
const WASM_NAMES: Record<SupportedLanguage, string> = {
  typescript: 'tree-sitter-typescript.wasm',
  javascript: 'tree-sitter-typescript.wasm',
  python: 'tree-sitter-python.wasm',
};

export class Parser implements IParser {
  private treeSitter: any = null;
  private parsers: Map<SupportedLanguage, any> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Dynamic import for ESM compatibility
    const TreeSitter = (await import('web-tree-sitter')).default;
    await TreeSitter.init();
    this.treeSitter = TreeSitter;

    // Resolve WASM directory from tree-sitter-wasms package
    const wasmDir = (() => {
      try {
        const pkgJson = require.resolve('tree-sitter-wasms/package.json');
        const path = require('path');
        return path.join(path.dirname(pkgJson), 'out');
      } catch {
        // Fallback: try resolving a known wasm file directly
        const path = require('path');
        const wasmFile = require.resolve('tree-sitter-wasms/out/tree-sitter-typescript.wasm');
        return path.dirname(wasmFile);
      }
    })();

    const path = require('path');
    const loaded = new Map<string, any>(); // cache by wasm filename

    for (const lang of ['typescript', 'javascript', 'python'] as SupportedLanguage[]) {
      const wasmName = WASM_NAMES[lang];
      if (!loaded.has(wasmName)) {
        const wasmPath = path.join(wasmDir, wasmName);
        const grammar = await TreeSitter.Language.load(wasmPath);
        loaded.set(wasmName, grammar);
      }
      const parser = new TreeSitter();
      parser.setLanguage(loaded.get(wasmName));
      this.parsers.set(lang, parser);
    }

    this.initialized = true;
  }

  async parse(source: string, language: SupportedLanguage): Promise<ASTNode[]> {
    if (!this.initialized) {
      throw new Error('Parser not initialized. Call initialize() first.');
    }

    if (!source || source.trim() === '') {
      return [];
    }

    const parser = this.parsers.get(language);
    if (!parser) {
      throw new Error(`No parser available for language: ${language}`);
    }

    try {
      const tree = parser.parse(source);
      return extractNodes(tree.rootNode, language, source);
    } catch (err: unknown) {
      // Only swallow known Tree-sitter parse/syntax errors.
      // Re-throw unexpected failures (WASM crashes, OOM, etc.) so they
      // surface instead of silently returning an empty result.
      const msg = err instanceof Error ? err.message : String(err);
      const isParseError =
        msg.includes('parse') ||
        msg.includes('syntax') ||
        msg.includes('unexpected') ||
        msg.includes('SyntaxError');
      if (isParseError) {
        return [];
      }
      throw err;
    }
  }

  supportsLanguage(language: SupportedLanguage): boolean {
    return ['typescript', 'javascript', 'python'].includes(language);
  }
}
