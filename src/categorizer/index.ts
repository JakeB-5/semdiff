// Categorizer Module — pure function, no state, no side effects

import type { ICategorizer, SemanticChange, ChangeCategory } from '../types.js';

/** Returns a human-friendly label for a category */
export function categoryLabel(cat: ChangeCategory): string {
  return cat.charAt(0).toUpperCase() + cat.slice(1);
}

export class Categorizer implements ICategorizer {
  categorize(change: Omit<SemanticChange, 'category'>): ChangeCategory {
    const { changeType, isExported } = change;
    const exported = isExported === true;

    switch (changeType) {
      // --- Removals ---
      case 'removeFunction':
        return exported ? 'breaking' : 'refactor';
      case 'removeMethod':
        return exported ? 'breaking' : 'refactor';
      case 'removeClass':
        return exported ? 'breaking' : 'refactor';
      case 'removeExport':
        return 'breaking';
      case 'removeParam':
        return exported ? 'breaking' : 'fix';
      case 'removeProperty':
        return exported ? 'breaking' : 'refactor';
      case 'removeImport':
        return 'refactor';
      case 'removeVariable':
        return 'refactor';

      // --- Type changes ---
      case 'changeParamType':
        return exported ? 'breaking' : 'fix';
      case 'changeReturnType':
        return exported ? 'breaking' : 'fix';
      case 'changePropertyType':
        return exported ? 'breaking' : 'fix';
      case 'changeVariableType':
        return 'refactor';

      // --- Additions ---
      case 'addFunction':
        return exported ? 'feature' : 'refactor';
      case 'addClass':
        return exported ? 'feature' : 'refactor';
      case 'addMethod':
        return 'feature';
      case 'addExport':
        return 'feature';
      case 'addParam':
        return 'feature';
      case 'addProperty':
        return exported ? 'feature' : 'refactor';
      case 'addImport':
        return 'refactor';
      case 'addVariable':
        return 'refactor';

      // --- Renames / moves ---
      case 'renameFunction':
        return 'refactor';
      case 'renameVariable':
        return 'refactor';
      case 'renameParam':
        return 'refactor';
      case 'moveFunction':
        return 'refactor';

      // --- Body / style ---
      case 'bodyChange':
        return 'fix';
      case 'formattingChange':
        return 'style';

      default:
        return 'refactor';
    }
  }
}
