// ============================================================
// SemDiff — Shared Type Definitions (Integration Contract)
// ============================================================
// Both Builder A (Core Engine) and Builder B (Interface Layer)
// code against these types. Changes here must be coordinated.
// ============================================================

// --- Language Support ---

/** Languages supported by SemDiff's Tree-sitter integration */
export type SupportedLanguage = 'typescript' | 'javascript' | 'python';

/** Map file extensions to supported languages */
export const EXTENSION_LANGUAGE_MAP: Record<string, SupportedLanguage> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
};

// --- AST Node Representation ---

/** Simplified AST node for comparison purposes */
export interface ASTNode {
  /** Tree-sitter node type (e.g., 'function_declaration', 'class_definition') */
  type: string;
  /** The symbol name (function name, class name, variable name, etc.) */
  name: string;
  /** Full text content of the node */
  text: string;
  /** Start position in source */
  startPosition: Position;
  /** End position in source */
  endPosition: Position;
  /** Direct children that are themselves named symbols */
  children: ASTNode[];
}

export interface Position {
  row: number;
  column: number;
}

// --- Semantic Change Types ---

/** The impact category of a change */
export type ChangeCategory = 'breaking' | 'feature' | 'refactor' | 'style' | 'fix';

/**
 * Specific kind of structural change detected.
 * Used for precise identification of what happened.
 */
export type ChangeType =
  // Function-level changes
  | 'addFunction'
  | 'removeFunction'
  | 'renameFunction'
  | 'moveFunction'
  // Parameter changes
  | 'addParam'
  | 'removeParam'
  | 'changeParamType'
  | 'renameParam'
  // Return type changes
  | 'changeReturnType'
  // Class/interface changes
  | 'addClass'
  | 'removeClass'
  | 'addMethod'
  | 'removeMethod'
  | 'addProperty'
  | 'removeProperty'
  | 'changePropertyType'
  // Import/export changes
  | 'addImport'
  | 'removeImport'
  | 'addExport'
  | 'removeExport'
  // Variable changes
  | 'addVariable'
  | 'removeVariable'
  | 'renameVariable'
  | 'changeVariableType'
  // Body/logic changes
  | 'bodyChange'
  // Style-only changes
  | 'formattingChange';

/** A single semantic change detected between two versions of a file */
export interface SemanticChange {
  /** The type of structural change */
  changeType: ChangeType;
  /** Impact category */
  category: ChangeCategory;
  /** Name of the symbol affected (e.g., function name, class name) */
  symbolName: string;
  /** Human-readable description of the change */
  description: string;
  /** Location in the NEW file (or OLD file for removals) */
  location: Position;
  /** For renames/moves: the original name */
  oldName?: string;
  /** Whether the symbol is exported/public */
  isExported?: boolean;
}

// --- File Analysis ---

/** Result of analyzing a single file's changes */
export interface FileAnalysis {
  /** Path relative to repository root */
  filePath: string;
  /** Detected language */
  language: SupportedLanguage;
  /** List of semantic changes found */
  changes: SemanticChange[];
  /** False if only formatting/whitespace changed */
  hasSemanticChanges: boolean;
}

// --- Diff Report ---

/** Summary counts by category */
export type ChangeSummary = Record<ChangeCategory, number>;

/** Complete diff report for a ref range */
export interface DiffReport {
  /** The Git ref range that was analyzed (e.g., "HEAD~1..HEAD") */
  refRange: string;
  /** Analysis results per file */
  files: FileAnalysis[];
  /** Aggregate counts by category */
  summary: ChangeSummary;
  /** Total number of files analyzed */
  totalFiles: number;
  /** Number of files with semantic changes */
  filesWithChanges: number;
}

// --- Git Layer Types ---

/** Status of a file in the diff */
export type FileStatus = 'added' | 'deleted' | 'modified' | 'renamed';

/** Metadata about a changed file from Git */
export interface GitFileChange {
  /** File path (new path if renamed) */
  filePath: string;
  /** Old file path (only set for renames) */
  oldFilePath?: string;
  /** Type of change in Git */
  status: FileStatus;
  /** Source content BEFORE the change (empty string for added files) */
  beforeContent: string;
  /** Source content AFTER the change (empty string for deleted files) */
  afterContent: string;
}

/** Parsed ref range for Git operations */
export interface RefRange {
  /** The "from" ref (older) */
  from: string;
  /** The "to" ref (newer) */
  to: string;
  /** Original string as provided by user */
  raw: string;
}

// --- CLI Types ---

/** Output format for rendering */
export type OutputFormat = 'terminal' | 'json' | 'markdown';

/** CLI options parsed from command-line arguments */
export interface CLIOptions {
  /** Output format */
  format: OutputFormat;
  /** Filter to specific categories */
  filter?: ChangeCategory[];
  /** Analyze staged changes instead of ref range */
  staged: boolean;
  /** Show only files with changes (hide "no semantic changes" entries) */
  changesOnly: boolean;
  /** The ref range argument (e.g., "HEAD~1..HEAD") */
  refRange?: string;
}

// --- Parser Interface ---

/**
 * Interface for the AST parser module.
 * Builder A implements this.
 */
export interface IParser {
  /**
   * Initialize the parser (load WASM grammars).
   * Must be called before parse().
   */
  initialize(): Promise<void>;

  /**
   * Parse source code into a simplified AST.
   * Extracts only semantically meaningful top-level and nested symbols.
   */
  parse(source: string, language: SupportedLanguage): Promise<ASTNode[]>;

  /**
   * Check if a language is supported.
   */
  supportsLanguage(language: SupportedLanguage): boolean;
}

// --- Differ Interface ---

/**
 * Interface for the AST differ module.
 * Builder A implements this.
 */
export interface IDiffer {
  /**
   * Compare two AST representations and produce semantic changes.
   * @param before - AST nodes from the old version (empty array for new files)
   * @param after - AST nodes from the new version (empty array for deleted files)
   * @param language - The language being analyzed
   */
  diff(before: ASTNode[], after: ASTNode[], language: SupportedLanguage): SemanticChange[];
}

// --- Categorizer Interface ---

/**
 * Interface for the change categorizer.
 * Builder A implements this.
 */
export interface ICategorizer {
  /**
   * Assign a category to a semantic change based on its type and context.
   * This is called by the differ for each detected change.
   */
  categorize(change: Omit<SemanticChange, 'category'>): ChangeCategory;
}

// --- Formatter Interface ---

/**
 * Interface for output formatters.
 * Builder B implements this.
 */
export interface IFormatter {
  /**
   * Render a DiffReport into a string for output.
   */
  format(report: DiffReport, options?: FormatOptions): string;
}

export interface FormatOptions {
  /** Filter to show only certain categories */
  filter?: ChangeCategory[];
  /** Hide files with no semantic changes */
  changesOnly?: boolean;
}

// --- Git Service Interface ---

/**
 * Interface for Git operations.
 * Builder B implements this.
 */
export interface IGitService {
  /**
   * Get the list of changed files with their before/after content.
   */
  getChangedFiles(refRange: RefRange): Promise<GitFileChange[]>;

  /**
   * Get staged changes (for --staged flag).
   */
  getStagedChanges(): Promise<GitFileChange[]>;

  /**
   * Parse a ref range string into structured RefRange.
   * Supports: "HEAD~1..HEAD", "main..feature", "abc123..def456", "HEAD~3"
   */
  parseRefRange(input: string): RefRange;

  /**
   * Validate that the current directory is a Git repository.
   */
  validateRepository(): Promise<boolean>;
}

// --- Pipeline Orchestrator ---

/**
 * The main pipeline that connects Git -> Parser -> Differ -> Categorizer -> Report.
 * Builder B implements this, consuming Builder A's modules.
 */
export interface IPipeline {
  /**
   * Run the full analysis pipeline.
   */
  analyze(options: CLIOptions): Promise<DiffReport>;
}

// --- Error Types ---

export class SemDiffError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly cause?: Error,
  ) {
    super(message);
    this.name = 'SemDiffError';
  }
}

export type ErrorCode =
  | 'NOT_A_GIT_REPO'
  | 'INVALID_REF_RANGE'
  | 'REF_NOT_FOUND'
  | 'PARSER_INIT_FAILED'
  | 'PARSE_ERROR'
  | 'UNSUPPORTED_LANGUAGE'
  | 'GIT_ERROR'
  | 'UNKNOWN';
