// Node Extractor — walks Tree-sitter CST and extracts simplified ASTNode objects

import type { ASTNode, SupportedLanguage } from '../types.js';

function makePosition(pos: { row: number; column: number }) {
  return { row: pos.row, column: pos.column };
}

function nodeText(node: any, source: string): string {
  return source.slice(node.startIndex, node.endIndex);
}

// ─── TypeScript / JavaScript ────────────────────────────────────────────────

const TS_NAMED_TYPES = new Set([
  'function_declaration',
  'class_declaration',
  'interface_declaration',
  'type_alias_declaration',
  'variable_declaration',
  'lexical_declaration',
  'import_statement',
  'export_statement',
  'export_default_declaration',
]);

function extractTSName(node: any): string {
  // direct name child (function/class/interface/type_alias)
  const nameNode = node.childForFieldName?.('name') ?? node.namedChildren?.find((c: any) => c.type === 'identifier' || c.type === 'type_identifier');
  if (nameNode) return nameNode.text ?? '';
  return '';
}

function extractTSNodeName(node: any, source: string): string {
  const t = node.type;

  if (t === 'function_declaration' || t === 'class_declaration' || t === 'interface_declaration' || t === 'type_alias_declaration') {
    return extractTSName(node);
  }

  if (t === 'variable_declaration' || t === 'lexical_declaration') {
    // get first declarator name
    const declarator = node.namedChildren?.find((c: any) => c.type === 'variable_declarator');
    if (declarator) {
      const nameNode = declarator.childForFieldName?.('name') ?? declarator.namedChildren?.[0];
      return nameNode?.text ?? '';
    }
    return '';
  }

  if (t === 'import_statement') {
    // Use full text as the "name" for deduplication key; trim to first line
    return nodeText(node, source).split('\n')[0]?.trim() ?? '';
  }

  return '';
}

function isExportedNode(node: any): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (parent.type === 'export_statement') return true;
  if (parent.type === 'program') return false;
  return isExportedNode(parent);
}

function extractTSMethods(classNode: any, source: string): ASTNode[] {
  const methods: ASTNode[] = [];
  const body = classNode.childForFieldName?.('body') ?? classNode.namedChildren?.find((c: any) => c.type === 'class_body');
  if (!body) return methods;

  for (const child of body.namedChildren ?? []) {
    if (child.type === 'method_definition' || child.type === 'public_field_definition') {
      const nameNode = child.childForFieldName?.('name') ?? child.namedChildren?.find((c: any) => c.type === 'property_identifier' || c.type === 'identifier');
      const name = nameNode?.text ?? '';
      if (!name) continue;
      methods.push({
        type: 'method',
        name,
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: [],
      });
    }
  }
  return methods;
}

function extractTSInterfaceProps(ifaceNode: any, source: string): ASTNode[] {
  const props: ASTNode[] = [];
  const body = ifaceNode.childForFieldName?.('body') ?? ifaceNode.namedChildren?.find((c: any) => c.type === 'object_type');
  if (!body) return props;

  for (const child of body.namedChildren ?? []) {
    if (child.type === 'property_signature' || child.type === 'method_signature') {
      const nameNode = child.namedChildren?.[0];
      const name = nameNode?.text ?? '';
      if (!name) continue;
      props.push({
        type: 'property',
        name,
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: [],
      });
    }
  }
  return props;
}

function processExportStatement(node: any, source: string, results: ASTNode[]) {
  // export_statement wraps another declaration
  for (const child of node.namedChildren ?? []) {
    if (child.type === 'export_clause') {
      // export { foo, bar }
      results.push({
        type: 'export',
        name: nodeText(node, source).split('\n')[0]?.trim() ?? '',
        text: nodeText(node, source),
        startPosition: makePosition(node.startPosition),
        endPosition: makePosition(node.endPosition),
        children: [],
      });
      return;
    }
    // inner declaration — recurse with export flag baked into text
    processTSTopLevelNode(child, source, results, true);
  }
}

function processTSTopLevelNode(node: any, source: string, results: ASTNode[], isExported = false) {
  const t = node.type;

  if (t === 'export_statement') {
    processExportStatement(node, source, results);
    return;
  }

  if (t === 'export_default_declaration') {
    results.push({
      type: 'export',
      name: 'default',
      text: nodeText(node, source),
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: [],
    });
    return;
  }

  if (t === 'function_declaration') {
    const name = extractTSNodeName(node, source);
    if (!name) return;
    const text = isExported ? `export ${nodeText(node, source)}` : nodeText(node, source);
    results.push({
      type: 'function',
      name,
      text,
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: [],
    });
    return;
  }

  if (t === 'class_declaration') {
    const name = extractTSNodeName(node, source);
    if (!name) return;
    const text = isExported ? `export ${nodeText(node, source)}` : nodeText(node, source);
    results.push({
      type: 'class',
      name,
      text,
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: extractTSMethods(node, source),
    });
    return;
  }

  if (t === 'interface_declaration') {
    const name = extractTSNodeName(node, source);
    if (!name) return;
    const text = isExported ? `export ${nodeText(node, source)}` : nodeText(node, source);
    results.push({
      type: 'interface',
      name,
      text,
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: extractTSInterfaceProps(node, source),
    });
    return;
  }

  if (t === 'type_alias_declaration') {
    const name = extractTSNodeName(node, source);
    if (!name) return;
    const text = isExported ? `export ${nodeText(node, source)}` : nodeText(node, source);
    results.push({
      type: 'type',
      name,
      text,
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: [],
    });
    return;
  }

  if (t === 'lexical_declaration' || t === 'variable_declaration') {
    // Could be arrow functions or plain variables
    for (const declarator of node.namedChildren?.filter((c: any) => c.type === 'variable_declarator') ?? []) {
      const nameNode = declarator.childForFieldName?.('name') ?? declarator.namedChildren?.[0];
      const name = nameNode?.text ?? '';
      if (!name) continue;

      const valueNode = declarator.childForFieldName?.('value') ?? declarator.namedChildren?.find((_: any, i: number) => i > 0);
      const isArrow = valueNode?.type === 'arrow_function';
      const text = isExported ? `export ${nodeText(node, source)}` : nodeText(node, source);

      results.push({
        type: isArrow ? 'function' : 'variable',
        name,
        text,
        startPosition: makePosition(node.startPosition),
        endPosition: makePosition(node.endPosition),
        children: [],
      });
    }
    return;
  }

  if (t === 'import_statement') {
    results.push({
      type: 'import',
      name: nodeText(node, source).split('\n')[0]?.trim() ?? '',
      text: nodeText(node, source),
      startPosition: makePosition(node.startPosition),
      endPosition: makePosition(node.endPosition),
      children: [],
    });
    return;
  }
}

function extractTSNodes(rootNode: any, source: string): ASTNode[] {
  const results: ASTNode[] = [];
  for (const child of rootNode.namedChildren ?? []) {
    processTSTopLevelNode(child, source, results);
  }
  return results;
}

// ─── Python ─────────────────────────────────────────────────────────────────

function extractPyMethods(classNode: any, source: string): ASTNode[] {
  const methods: ASTNode[] = [];
  const body = classNode.childForFieldName?.('body') ?? classNode.namedChildren?.find((c: any) => c.type === 'block');
  if (!body) return methods;

  for (const child of body.namedChildren ?? []) {
    if (child.type === 'function_definition' || child.type === 'decorated_definition') {
      const funcNode = child.type === 'decorated_definition'
        ? child.namedChildren?.find((c: any) => c.type === 'function_definition')
        : child;
      if (!funcNode) continue;
      const nameNode = funcNode.childForFieldName?.('name') ?? funcNode.namedChildren?.find((c: any) => c.type === 'identifier');
      const name = nameNode?.text ?? '';
      if (!name) continue;
      methods.push({
        type: 'method',
        name,
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: [],
      });
    }
  }
  return methods;
}

function extractPyNodes(rootNode: any, source: string): ASTNode[] {
  const results: ASTNode[] = [];

  for (const child of rootNode.namedChildren ?? []) {
    const t = child.type;

    if (t === 'function_definition' || t === 'decorated_definition') {
      const funcNode = t === 'decorated_definition'
        ? child.namedChildren?.find((c: any) => c.type === 'function_definition')
        : child;
      if (!funcNode) continue;
      const nameNode = funcNode.childForFieldName?.('name') ?? funcNode.namedChildren?.find((c: any) => c.type === 'identifier');
      const name = nameNode?.text ?? '';
      if (!name) continue;
      results.push({
        type: 'function',
        name,
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: [],
      });
      continue;
    }

    if (t === 'class_definition') {
      const nameNode = child.childForFieldName?.('name') ?? child.namedChildren?.find((c: any) => c.type === 'identifier');
      const name = nameNode?.text ?? '';
      if (!name) continue;
      results.push({
        type: 'class',
        name,
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: extractPyMethods(child, source),
      });
      continue;
    }

    if (t === 'import_statement' || t === 'import_from_statement') {
      results.push({
        type: 'import',
        name: nodeText(child, source).split('\n')[0]?.trim() ?? '',
        text: nodeText(child, source),
        startPosition: makePosition(child.startPosition),
        endPosition: makePosition(child.endPosition),
        children: [],
      });
      continue;
    }

    if (t === 'expression_statement') {
      // module-level assignment: x = ...
      const assign = child.namedChildren?.find((c: any) => c.type === 'assignment');
      if (assign) {
        const leftNode = assign.childForFieldName?.('left') ?? assign.namedChildren?.[0];
        const name = leftNode?.text ?? '';
        if (name) {
          results.push({
            type: 'variable',
            name,
            text: nodeText(child, source),
            startPosition: makePosition(child.startPosition),
            endPosition: makePosition(child.endPosition),
            children: [],
          });
        }
      }
      continue;
    }

    if (t === 'assignment') {
      const leftNode = child.childForFieldName?.('left') ?? child.namedChildren?.[0];
      const name = leftNode?.text ?? '';
      if (name) {
        results.push({
          type: 'variable',
          name,
          text: nodeText(child, source),
          startPosition: makePosition(child.startPosition),
          endPosition: makePosition(child.endPosition),
          children: [],
        });
      }
      continue;
    }
  }

  return results;
}

// ─── Entry Point ─────────────────────────────────────────────────────────────

export function extractNodes(rootNode: any, language: SupportedLanguage, source: string = ''): ASTNode[] {
  if (language === 'typescript' || language === 'javascript') {
    return extractTSNodes(rootNode, source);
  }
  if (language === 'python') {
    return extractPyNodes(rootNode, source);
  }
  return [];
}
