// Differ Module — compares two ASTNode[] lists and produces SemanticChange[]

import type { IDiffer, ASTNode, SemanticChange, SupportedLanguage, ChangeType, Position } from '../types.js';
import { Categorizer } from '../categorizer/index.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

// Normalizes for formatting-only comparison: collapses whitespace AND
// strips trailing semicolons and normalizes spacing around punctuation
function normalizeForStyle(s: string): string {
  return s
    .replace(/\s+/g, ' ')           // collapse whitespace
    .replace(/;/g, '')              // remove all semicolons (style difference)
    .replace(/\s*,\s*/g, ',')      // normalize commas
    .replace(/\s*\(\s*/g, '(')     // normalize open paren
    .replace(/\s*\)\s*/g, ')')     // normalize close paren
    .replace(/\s*\+\s*/g, '+')     // normalize operators
    .replace(/\s*=\s*/g, '=')      // normalize equals
    .trim();
}

function textSimilarity(a: string, b: string): number {
  const na = normalizeWhitespace(a);
  const nb = normalizeWhitespace(b);
  if (na === nb) return 1;
  const la = na.length;
  const lb = nb.length;
  if (la === 0 && lb === 0) return 1;
  if (la === 0 || lb === 0) return 0;
  // Levenshtein distance — capped at 1000 chars each to stay O(n*m) bounded
  const A = la > 1000 ? na.slice(0, 1000) : na;
  const B = lb > 1000 ? nb.slice(0, 1000) : nb;
  const rows = A.length + 1;
  const cols = B.length + 1;
  const dp: number[] = Array(cols).fill(0);
  for (let j = 0; j < cols; j++) dp[j] = j;
  for (let i = 1; i < rows; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j < cols; j++) {
      const temp = dp[j];
      dp[j] = A[i - 1] === B[j - 1]
        ? prev
        : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  const distance = dp[B.length];
  return 1 - distance / Math.max(A.length, B.length);
}

function isExported(node: ASTNode, language?: SupportedLanguage): boolean {
  if (language === 'python') {
    // Python convention: symbols not prefixed with '_' are considered public/exported
    return !node.name.startsWith('_');
  }
  return node.text.trimStart().startsWith('export');
}

function nodeKey(node: ASTNode): string {
  return `${node.type}:${node.name}`;
}

// Extract parameter list string from a function's text
function extractParamString(text: string, language: SupportedLanguage): string {
  if (language === 'python') {
    // def name(...):
    const m = text.match(/def\s+\w+\s*\(([^)]*)\)/s);
    return m ? m[1] : '';
  }
  // TypeScript/JavaScript: find first balanced parens
  const start = text.indexOf('(');
  if (start === -1) return '';
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  return end === -1 ? '' : text.slice(start + 1, end);
}

function splitParams(paramStr: string): string[] {
  if (!paramStr.trim()) return [];
  // Split by comma, respecting nested generics/brackets
  const params: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of paramStr) {
    if (ch === '(' || ch === '<' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === '>' || ch === ']' || ch === '}') depth--;
    else if (ch === ',' && depth === 0) {
      params.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) params.push(current.trim());
  return params.filter(Boolean);
}

// Get just the parameter name (strip type annotations)
function paramName(param: string, language: SupportedLanguage): string {
  // Python: "self", "user_id: int", "cache" → just first token
  // TS: "ctx: any", "verbose: boolean = false", "x: number" → first token before : or =
  const stripped = param.replace(/^\.\.\./, '').trim(); // rest params
  const m = stripped.match(/^(\w+)/);
  return m ? m[1] : stripped;
}

// Get the type annotation of a parameter (TS: after ':', before '=' or end)
function paramType(param: string, language: SupportedLanguage): string {
  if (language === 'python') {
    // "user_id: int" → "int"
    const m = param.match(/\w+\s*:\s*(.+)/);
    return m ? m[1].trim() : '';
  }
  // TS: "x: number = 0" → "number", "ctx: Foo<Bar>" → "Foo<Bar>"
  const stripped = param.replace(/^\.\.\./, '').trim();
  const colonIdx = stripped.indexOf(':');
  if (colonIdx === -1) return '';
  const afterColon = stripped.slice(colonIdx + 1);
  // Strip default value after '='
  const eqIdx = afterColon.indexOf('=');
  return (eqIdx === -1 ? afterColon : afterColon.slice(0, eqIdx)).trim();
}

// Extract return type from function text (TS only)
function extractReturnType(text: string): string {
  // Look for ): ReturnType pattern
  const m = text.match(/\)\s*:\s*([^{;=\n]+)/);
  return m ? m[1].trim() : '';
}

// Compare parameters and emit changes
function compareParams(
  beforeText: string,
  afterText: string,
  language: SupportedLanguage,
  symbolName: string,
  exported: boolean,
  location: Position,
  categorizer: Categorizer,
): SemanticChange[] {
  const changes: SemanticChange[] = [];
  const beforeParams = splitParams(extractParamString(beforeText, language));
  const afterParams = splitParams(extractParamString(afterText, language));

  const beforeNames = beforeParams.map(p => paramName(p, language));
  const afterNames = afterParams.map(p => paramName(p, language));

  // Step A: Detect renames FIRST (same position, different name)
  // Track which before/after indices are consumed by a rename
  const renamedBeforeIdx = new Set<number>();
  const renamedAfterIdx = new Set<number>();

  for (let i = 0; i < beforeNames.length; i++) {
    if (afterNames.includes(beforeNames[i])) continue; // still present — not a rename
    const afterAtIdx = afterNames[i];
    if (afterAtIdx !== undefined && !beforeNames.includes(afterAtIdx)) {
      // Same position, different name — treat as rename
      renamedBeforeIdx.add(i);
      renamedAfterIdx.add(i);
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'renameParam',
        symbolName,
        description: `Renamed parameter '${beforeNames[i]}' to '${afterAtIdx}' in '${symbolName}'`,
        location,
        oldName: beforeNames[i],
        isExported: exported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  // Step B: changeParamType — same name present in both, but type differs
  for (let i = 0; i < beforeNames.length; i++) {
    const name = beforeNames[i];
    const afterIdx = afterNames.indexOf(name);
    if (afterIdx === -1) continue; // not in after — handled below
    const bType = paramType(beforeParams[i], language);
    const aType = paramType(afterParams[afterIdx], language);
    if (bType && aType && bType !== aType) {
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'changeParamType',
        symbolName,
        description: `Parameter '${name}' type changed from '${bType}' to '${aType}' in '${symbolName}'`,
        location,
        isExported: exported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  // Step C: Added params (in after but not in before, and not a rename target)
  for (let i = 0; i < afterNames.length; i++) {
    if (renamedAfterIdx.has(i)) continue;
    if (!beforeNames.includes(afterNames[i])) {
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'addParam',
        symbolName,
        description: `Added parameter '${afterNames[i]}' to '${symbolName}'`,
        location,
        isExported: exported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  // Step D: Removed params (in before but not in after, and not a rename source)
  for (let i = 0; i < beforeNames.length; i++) {
    if (renamedBeforeIdx.has(i)) continue;
    if (!afterNames.includes(beforeNames[i])) {
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'removeParam',
        symbolName,
        description: `Removed parameter '${beforeNames[i]}' from '${symbolName}'`,
        location,
        isExported: exported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  // Return type change (TS only)
  if (language !== 'python') {
    const beforeRet = extractReturnType(beforeText);
    const afterRet = extractReturnType(afterText);
    if (beforeRet && afterRet && beforeRet !== afterRet) {
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'changeReturnType',
        symbolName,
        description: `Return type of '${symbolName}' changed from '${beforeRet}' to '${afterRet}'`,
        location,
        isExported: exported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  return changes;
}

// Compare class/interface/type children
function compareChildren(
  beforeChildren: ASTNode[],
  afterChildren: ASTNode[],
  parentName: string,
  parentExported: boolean,
  categorizer: Categorizer,
  parentType: string = 'class',
  language: SupportedLanguage = 'typescript',
): SemanticChange[] {
  const changes: SemanticChange[] = [];
  const isInterface = parentType === 'interface' || parentType === 'type';
  const beforeMap = new Map(beforeChildren.map(c => [c.name, c]));
  const afterMap = new Map(afterChildren.map(c => [c.name, c]));

  for (const [name, bChild] of beforeMap) {
    if (!afterMap.has(name)) {
      const changeType = isInterface ? 'removeProperty' : 'removeMethod';
      const label = isInterface ? 'property' : 'method';
      const containerLabel = isInterface ? 'interface' : 'class';
      const partial: Omit<SemanticChange, 'category'> = {
        changeType,
        symbolName: name,
        description: `Removed ${label} '${name}' from ${containerLabel} '${parentName}'`,
        location: bChild.startPosition,
        isExported: parentExported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    }
  }

  for (const [name, aChild] of afterMap) {
    if (!beforeMap.has(name)) {
      const changeType = isInterface ? 'addProperty' : 'addMethod';
      const label = isInterface ? 'property' : 'method';
      const containerLabel = isInterface ? 'interface' : 'class';
      const partial: Omit<SemanticChange, 'category'> = {
        changeType,
        symbolName: name,
        description: `Added ${label} '${name}' to ${containerLabel} '${parentName}'`,
        location: aChild.startPosition,
        isExported: parentExported,
      };
      changes.push({ ...partial, category: categorizer.categorize(partial) });
    } else {
      const bChild = beforeMap.get(name)!;
      const aChild2 = afterMap.get(name)!;
      if (normalizeWhitespace(bChild.text) !== normalizeWhitespace(aChild2.text)) {
        if (isInterface) {
          // Check if type changed
          const bType = extractVariableType(bChild.text, 'typescript');
          const aType = extractVariableType(aChild2.text, 'typescript');
          if (bType && aType && bType !== aType) {
            const partial: Omit<SemanticChange, 'category'> = {
              changeType: 'changePropertyType',
              symbolName: name,
              description: `Property '${name}' type changed from '${bType}' to '${aType}' in interface '${parentName}'`,
              location: aChild2.startPosition,
              isExported: parentExported,
            };
            changes.push({ ...partial, category: categorizer.categorize(partial) });
          } else {
            const partial: Omit<SemanticChange, 'category'> = {
              changeType: 'changePropertyType',
              symbolName: name,
              description: `Property '${name}' changed in interface '${parentName}'`,
              location: aChild2.startPosition,
              isExported: parentExported,
            };
            changes.push({ ...partial, category: categorizer.categorize(partial) });
          }
        } else {
          // For class methods: check param changes first, then body change
          const paramChanges = compareParams(
            bChild.text, aChild2.text, language,
            name, parentExported, aChild2.startPosition,
            categorizer,
          );
          changes.push(...paramChanges);

          // Also emit bodyChange if body differs beyond params
          const bBody = stripFunctionSignature(bChild.text, language);
          const aBody = stripFunctionSignature(aChild2.text, language);
          if (normalizeWhitespace(bBody) !== normalizeWhitespace(aBody)) {
            const partial: Omit<SemanticChange, 'category'> = {
              changeType: 'bodyChange',
              symbolName: name,
              description: `Method '${name}' body changed in class '${parentName}'`,
              location: aChild2.startPosition,
              isExported: parentExported,
            };
            changes.push({ ...partial, category: categorizer.categorize(partial) });
          }
        }
      }
    }
  }

  return changes;
}

// ─── Differ ──────────────────────────────────────────────────────────────────

export class Differ implements IDiffer {
  private categorizer: Categorizer;

  constructor(categorizer?: Categorizer) {
    this.categorizer = categorizer ?? new Categorizer();
  }

  diff(before: ASTNode[], after: ASTNode[], language: SupportedLanguage): SemanticChange[] {
    const changes: SemanticChange[] = [];

    // Edge cases
    if (before.length === 0 && after.length === 0) return [];

    // Step 1: Build maps
    const beforeMap = new Map<string, ASTNode>();
    const afterMap = new Map<string, ASTNode>();

    for (const node of before) beforeMap.set(nodeKey(node), node);
    for (const node of after) afterMap.set(nodeKey(node), node);

    const renamedAfterKeys = new Set<string>();

    // Step 2: Detect removals (and renames)
    for (const [key, bNode] of beforeMap) {
      if (!afterMap.has(key)) {
        // Check for rename: same type, body >80% similar
        let renamed = false;
        for (const [aKey, aNode] of afterMap) {
          if (renamedAfterKeys.has(aKey)) continue;
          if (aNode.type !== bNode.type) continue;
          if (afterMap.has(key)) continue; // key exists in after, not a removal

          const similarity = textSimilarity(
            stripFunctionSignature(bNode.text, language),
            stripFunctionSignature(aNode.text, language),
          );

          if (similarity > 0.8) {
            // It's a rename
            renamedAfterKeys.add(aKey);
            renamed = true;

            const changeType: ChangeType =
              bNode.type === 'function' ? 'renameFunction' : 'renameVariable';

            const partial: Omit<SemanticChange, 'category'> = {
              changeType,
              symbolName: aNode.name,
              description: `Renamed '${bNode.name}' to '${aNode.name}'`,
              location: aNode.startPosition,
              oldName: bNode.name,
              isExported: isExported(aNode, language),
            };
            changes.push({ ...partial, category: this.categorizer.categorize(partial) });
            break;
          }
        }

        if (!renamed) {
          const changeType = removalChangeType(bNode.type);
          const partial: Omit<SemanticChange, 'category'> = {
            changeType,
            symbolName: bNode.name,
            description: `Removed ${bNode.type} '${bNode.name}'`,
            location: bNode.startPosition,
            isExported: isExported(bNode, language),
          };
          changes.push({ ...partial, category: this.categorizer.categorize(partial) });
        }
      }
    }

    // Step 3: Detect additions
    for (const [key, aNode] of afterMap) {
      if (!beforeMap.has(key) && !renamedAfterKeys.has(key)) {
        const changeType = additionChangeType(aNode.type);
        const partial: Omit<SemanticChange, 'category'> = {
          changeType,
          symbolName: aNode.name,
          description: `Added ${aNode.type} '${aNode.name}'`,
          location: aNode.startPosition,
          isExported: isExported(aNode, language),
        };
        changes.push({ ...partial, category: this.categorizer.categorize(partial) });
      }
    }

    // Step 4: Detect modifications (present in both maps)
    for (const [key, bNode] of beforeMap) {
      if (!afterMap.has(key)) continue;
      const aNode = afterMap.get(key)!;

      // For class/interface/type nodes, always compare children
      if (bNode.type === 'class' || bNode.type === 'interface' || bNode.type === 'type') {
        const childChanges = compareChildren(
          bNode.children, aNode.children,
          aNode.name, isExported(aNode, language),
          this.categorizer,
          bNode.type,
          language,
        );
        changes.push(...childChanges);
        continue;
      }

      if (bNode.text === aNode.text) continue; // identical

      const bNorm = normalizeWhitespace(bNode.text);
      const aNorm = normalizeWhitespace(aNode.text);

      if (bNorm === aNorm || normalizeForStyle(bNode.text) === normalizeForStyle(aNode.text)) {
        // Only formatting changed
        const partial: Omit<SemanticChange, 'category'> = {
          changeType: 'formattingChange',
          symbolName: aNode.name,
          description: `Formatting-only change in '${aNode.name}'`,
          location: aNode.startPosition,
          isExported: isExported(aNode, language),
        };
        changes.push({ ...partial, category: this.categorizer.categorize(partial) });
        continue;
      }

      // Structural difference
      const nodeType = bNode.type;

      if (nodeType === 'function') {
        const paramChanges = compareParams(
          bNode.text, aNode.text, language,
          aNode.name, isExported(aNode, language), aNode.startPosition,
          this.categorizer,
        );

        if (paramChanges.length > 0) {
          changes.push(...paramChanges);
          // Check if body also changed beyond param changes
          const bBody = stripFunctionSignature(bNode.text, language);
          const aBody = stripFunctionSignature(aNode.text, language);
          if (normalizeWhitespace(bBody) !== normalizeWhitespace(aBody)) {
            const partial: Omit<SemanticChange, 'category'> = {
              changeType: 'bodyChange',
              symbolName: aNode.name,
              description: `Body of '${aNode.name}' changed`,
              location: aNode.startPosition,
              isExported: isExported(aNode, language),
            };
            changes.push({ ...partial, category: this.categorizer.categorize(partial) });
          }
        } else {
          // No param changes — body-only change
          const partial: Omit<SemanticChange, 'category'> = {
            changeType: 'bodyChange',
            symbolName: aNode.name,
            description: `Body of '${aNode.name}' changed`,
            location: aNode.startPosition,
            isExported: isExported(aNode, language),
          };
          changes.push({ ...partial, category: this.categorizer.categorize(partial) });
        }
        continue;
      }

      if (nodeType === 'variable') {
        // Check type annotation change
        const bType = extractVariableType(bNode.text, language);
        const aType = extractVariableType(aNode.text, language);
        if (bType && aType && bType !== aType) {
          const partial: Omit<SemanticChange, 'category'> = {
            changeType: 'changeVariableType',
            symbolName: aNode.name,
            description: `Type of variable '${aNode.name}' changed from '${bType}' to '${aType}'`,
            location: aNode.startPosition,
            isExported: isExported(aNode, language),
          };
          changes.push({ ...partial, category: this.categorizer.categorize(partial) });
        } else {
          const partial: Omit<SemanticChange, 'category'> = {
            changeType: 'bodyChange',
            symbolName: aNode.name,
            description: `Value of '${aNode.name}' changed`,
            location: aNode.startPosition,
            isExported: isExported(aNode, language),
          };
          changes.push({ ...partial, category: this.categorizer.categorize(partial) });
        }
        continue;
      }

      // Default: body change
      const partial: Omit<SemanticChange, 'category'> = {
        changeType: 'bodyChange',
        symbolName: aNode.name,
        description: `'${aNode.name}' changed`,
        location: aNode.startPosition,
        isExported: isExported(aNode, language),
      };
      changes.push({ ...partial, category: this.categorizer.categorize(partial) });
    }

    return changes;
  }
}

// ─── Type Mapping Helpers ─────────────────────────────────────────────────────

function removalChangeType(nodeType: string): ChangeType {
  switch (nodeType) {
    case 'function': return 'removeFunction';
    case 'class': return 'removeClass';
    case 'method': return 'removeMethod';
    case 'interface': return 'removeClass'; // interfaces are type-level constructs, closest match
    case 'type': return 'removeClass';
    case 'variable': return 'removeVariable';
    case 'import': return 'removeImport';
    case 'export': return 'removeExport';
    default: return 'removeFunction';
  }
}

function additionChangeType(nodeType: string): ChangeType {
  switch (nodeType) {
    case 'function': return 'addFunction';
    case 'class': return 'addClass';
    case 'method': return 'addMethod';
    case 'interface': return 'addClass'; // interfaces are type-level constructs, closest match
    case 'type': return 'addClass';
    case 'variable': return 'addVariable';
    case 'import': return 'addImport';
    case 'export': return 'addExport';
    default: return 'addFunction';
  }
}

// Strip function signature to get just the body for similarity comparison
function stripFunctionSignature(text: string, language: SupportedLanguage): string {
  if (language === 'python') {
    const colonIdx = text.indexOf(':');
    return colonIdx !== -1 ? text.slice(colonIdx + 1).trim() : text;
  }
  // Find opening brace of body
  const braceIdx = text.indexOf('{');
  return braceIdx !== -1 ? text.slice(braceIdx).trim() : text;
}

function extractVariableType(text: string, language: SupportedLanguage): string {
  if (language === 'python') return '';
  // const x: Type = ...  or  let x: Type = ...
  const m = text.match(/:\s*([^=;{]+?)\s*(?:=|;|$)/);
  return m ? m[1].trim() : '';
}
