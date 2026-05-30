# AUTOSAR ARXML VSCode Extension Architecture

## 1. Goals

Build a VSCode extension that turns AUTOSAR ARXML projects into a semantic engineering workspace instead of a plain XML editing experience.

Primary goals:

- Parse all `*.arxml` files after a workspace is opened
- Build project-wide semantic indexes and reference relationships
- Open ARXML files in a custom editor instead of raw XML by default
- Present user-friendly tree, property, relation, and navigation views
- Support cross-file aggregation by AUTOSAR module such as `Can`, `CanIf`, `Com`, `Dcm`, `PduR`
- Provide extensibility for AI assistant, graph view, diagnostics, and future editing

Non-goals for MVP:

- Full ARXML editing and write-back
- Full AUTOSAR schema coverage
- Full validation engine for all vendor-specific constraints

## 2. Product Scope

### 2.1 MVP Scope

- Scan workspace for all ARXML files
- Parse XML into a normalized domain model
- Build global object index and reference graph
- Register a custom editor for ARXML files
- Show `Current File` tree view
- Show `Project View` module aggregation view
- Show node detail panel with properties and references
- Support jump-to-reference and back navigation
- Support incremental re-parse on file changes
- Support open raw XML from custom editor

### 2.2 Phase 2 Scope

- AI assistant panel embedded in extension tabs
- Semantic search
- Local graph visualization
- Diagnostics panel for missing or invalid references
- Cross-reference tracing

### 2.3 Phase 3 Scope

- Editable property panel
- XML write-back
- Diff and impact analysis
- Suggested fixes
- AUTOSAR-aware refactoring tools

## 3. High-Level Architecture

The system is divided into five layers:

1. Workspace integration layer
2. Parsing and normalization layer
3. Index and relation layer
4. VSCode extension application layer
5. Webview presentation layer

```mermaid
flowchart LR
    A["VSCode Workspace"] --> B["Workspace Scanner"]
    B --> C["XML Parser"]
    C --> D["ARXML Normalizer"]
    D --> E["Index Service"]
    E --> F["Reference Resolver"]
    E --> G["Diagnostics Service"]
    E --> H["Custom Editor Provider"]
    H --> I["Webview UI"]
    E --> J["Commands / Navigation"]
    E --> K["AI / Graph Services"]
```

## 4. Module Design

## 4.1 Workspace Integration Layer

Responsibilities:

- Detect workspace open
- Find all `*.arxml` files
- Watch add, change, delete events
- Trigger background parse/index updates
- Expose workspace lifecycle state to UI

Suggested modules:

- `WorkspaceScanner`
- `WorkspaceFileWatcher`
- `WorkspaceStateService`

Key behaviors:

- Initial full scan is asynchronous
- Large workspaces should parse in batches
- Index state should expose `idle`, `scanning`, `parsing`, `ready`, `error`

## 4.2 Parsing and Normalization Layer

Responsibilities:

- Parse XML safely into raw AST
- Normalize vendor/style differences into a unified domain model
- Extract semantic properties, child relationships, and references
- Classify nodes into modules and object types

Suggested modules:

- `XmlParser`
- `ArxmlNormalizer`
- `ModuleClassifier`
- `ReferenceExtractor`
- `ArPathResolver`
- `SchemaAdapterRegistry`

Design principle:

Never let the Webview consume raw XML tree directly. The Webview must consume a stable normalized model.

Two-step pipeline:

1. `XML -> RawAst`
2. `RawAst -> NormalizedNode[]`

AUTOSAR-specific rules:

- Treat `AR-Path` as a first-class reference primitive rather than a generic string
- Resolve references against a workspace-wide logical package tree, not only against the current file
- Preserve unresolved `AR-Path` references as explicit model objects for diagnostics and later recovery

## 4.3 Index and Relation Layer

Responsibilities:

- Build global indexes
- Resolve cross-file references
- Provide query APIs for UI and commands
- Provide reverse reference lookups
- Support incremental updates

Suggested modules:

- `WorkspaceIndexService`
- `ReferenceGraphService`
- `NodeQueryService`
- `IncrementalIndexUpdater`
- `VirtualPackageTreeService`
- `ArPathIndexService`

This layer is the core of the product.

## 4.4 VSCode Extension Application Layer

Responsibilities:

- Register custom editor
- Handle commands
- Bridge backend services and Webview
- Manage editor-specific state
- Expose diagnostics and navigation

Suggested modules:

- `ArxmlCustomEditorProvider`
- `WebviewMessageRouter`
- `CommandRegistry`
- `NavigationService`
- `DiagnosticsAdapter`

## 4.5 Webview Presentation Layer

Responsibilities:

- Render left navigation and right detail panels
- Keep UI state synchronized with backend
- Trigger actions such as jump, search, graph, AI ask
- Display loading, errors, and stale index states

Suggested modules:

- `AppShell`
- `SidebarTabs`
- `BreadcrumbBar`
- `CurrentFileTree`
- `ProjectModuleView`
- `NodeDetailPanel`
- `RelationPanel`
- `GraphPanel`
- `AiAssistantPanel`

## 5. Repository Layout

Suggested layout:

```text
docs/
  arxml-vscode-extension-architecture.md
src/
  extension/
    extension.ts
    commands/
      openRawXmlCommand.ts
      jumpToReferenceCommand.ts
      revealNodeCommand.ts
    editor/
      arxmlCustomEditorProvider.ts
      webviewMessageRouter.ts
    protocol/
      messages.ts
      dto.ts
    models/
      rawAst.ts
      normalizedNode.ts
      reference.ts
      diagnostics.ts
      workspaceState.ts
    services/
      workspace/
        workspaceScanner.ts
        workspaceFileWatcher.ts
      parser/
        xmlParser.ts
        arxmlNormalizer.ts
        moduleClassifier.ts
        schemaAdapterRegistry.ts
      index/
        workspaceIndexService.ts
        nodeQueryService.ts
        referenceGraphService.ts
        incrementalIndexUpdater.ts
      navigation/
        navigationService.ts
      diagnostics/
        diagnosticsService.ts
      ai/
        aiAssistantService.ts
      graph/
        graphService.ts
  webview/
    app/
      main.tsx
      App.tsx
      layout/
      components/
      pages/
      hooks/
      store/
      protocol/
      types/
```

## 6. Core Data Structures

## 6.1 Raw AST

This is intentionally close to XML and only used internally by parser/normalizer.

```ts
export interface RawXmlNode {
  tag: string;
  attributes: Record<string, string>;
  text?: string;
  children: RawXmlNode[];
  position?: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
  };
}
```

## 6.2 Normalized Node

This is the primary domain object shared across backend services.

```ts
export interface NormalizedArxmlNode {
  id: string;
  workspaceId: string;
  fileUri: string;
  xmlPath: string;
  semanticPath: string;
  module: ArxmlModule;
  type: string;
  category: string;
  shortName?: string;
  displayName: string;
  attributes: Record<string, ArxmlValue>;
  childIds: string[];
  referenceIds: string[];
  sourceRange?: SourceRange;
  sourceLine?: number;
  sourceColumn?: number;
  meta: NodeMeta;
}
```

```ts
export type ArxmlModule =
  | 'Can'
  | 'CanIf'
  | 'Com'
  | 'PduR'
  | 'Dcm'
  | 'Dem'
  | 'EcuC'
  | 'Os'
  | 'Unknown';
```

```ts
export type ArxmlValue =
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'enum'; value: string }
  | { kind: 'reference'; value: string; targetNodeId?: string }
  | { kind: 'list'; value: ArxmlValue[] }
  | { kind: 'object'; value: Record<string, ArxmlValue> };
```

```ts
export interface SourceRange {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}
```

```ts
export interface NodeMeta {
  schemaType?: string;
  vendorExtension?: boolean;
  variationPoint?: string;
  warnings: string[];
}
```

## 6.3 Reference Model

```ts
export interface ArxmlReference {
  id: string;
  sourceNodeId: string;
  sourceField: string;
  targetRef: string;
  arPath?: string;
  targetNodeId?: string;
  resolved: boolean;
  relationType: 'contains' | 'config-ref' | 'definition-ref' | 'instance-ref' | 'foreign';
  metadata?: Record<string, string>;
}
```

## 6.3.1 AR-Path Model

AUTOSAR references should be normalized around `AR-Path`, which is often the canonical logical identifier for cross-file links.

```ts
export interface ArPath {
  raw: string;
  segments: string[];
  normalized: string;
  packagePath: string;
  leafName: string;
  absolute: boolean;
}
```

```ts
export interface ArPathResolutionResult {
  arPath: ArPath;
  resolved: boolean;
  targetNodeId?: string;
  targetSemanticPath?: string;
  reason?: 'NOT_FOUND' | 'AMBIGUOUS' | 'PARTIAL_IMPORT' | 'INVALID_PATH';
}
```

## 6.4 File Parse Result

```ts
export interface ArxmlFileParseResult {
  fileUri: string;
  checksum: string;
  parsedAt: number;
  nodes: NormalizedArxmlNode[];
  references: ArxmlReference[];
  diagnostics: ParseDiagnostic[];
}
```

## 6.5 Diagnostics

```ts
export interface ParseDiagnostic {
  id: string;
  severity: 'info' | 'warning' | 'error';
  code:
    | 'XML_PARSE_ERROR'
    | 'UNRESOLVED_REFERENCE'
    | 'DUPLICATE_SHORT_NAME'
    | 'UNKNOWN_MODULE'
    | 'UNSUPPORTED_PATTERN';
  message: string;
  fileUri: string;
  range?: SourceRange;
  nodeId?: string;
}
```

## 6.6 Workspace Index

```ts
export interface WorkspaceIndex {
  nodesById: Map<string, NormalizedArxmlNode>;
  nodesByFile: Map<string, string[]>;
  nodesByModule: Map<ArxmlModule, string[]>;
  nodesByType: Map<string, string[]>;
  nodesByShortName: Map<string, string[]>;
  nodesBySemanticPath: Map<string, string>;
  nodesByArPath: Map<string, string[]>;
  referencesById: Map<string, ArxmlReference>;
  referencesBySource: Map<string, string[]>;
  referencesByTarget: Map<string, string[]>;
  diagnosticsByFile: Map<string, ParseDiagnostic[]>;
}
```

## 6.7 Virtual Package Tree

Because many AUTOSAR references are resolved by logical package path rather than file location, the workspace index must maintain a global virtual package tree spanning all imported ARXML files.

```ts
export interface VirtualPackageNode {
  id: string;
  name: string;
  packagePath: string;
  parentId?: string;
  childPackageIds: string[];
  memberNodeIds: string[];
}
```

Rules:

- The virtual package tree is logical and global to the workspace
- Multiple physical files may contribute nodes into the same logical package path
- Reference resolution first consults the virtual package tree and AR-Path index, not the current file
- Unresolved paths are preserved as unresolved reference objects instead of being dropped

## 7. Service Contracts

## 7.1 Parser Contract

```ts
export interface IArxmlParser {
  parseFile(fileUri: string, content: string): Promise<ArxmlFileParseResult>;
}
```

## 7.2 Index Contract

```ts
export interface IWorkspaceIndexService {
  initialize(workspaceFolders: readonly string[]): Promise<void>;
  rebuildAll(): Promise<void>;
  updateFile(fileUri: string): Promise<void>;
  removeFile(fileUri: string): Promise<void>;
  getNode(nodeId: string): NormalizedArxmlNode | undefined;
  getNodesByFile(fileUri: string): NormalizedArxmlNode[];
  getNodesByModule(module: ArxmlModule): NormalizedArxmlNode[];
  getOutgoingReferences(nodeId: string): ArxmlReference[];
  getIncomingReferences(nodeId: string): ArxmlReference[];
  onDidChangeIndex(listener: (event: WorkspaceIndexChangeEvent) => void): Disposable;
}
```

```ts
export interface WorkspaceIndexChangeEvent {
  kind: 'full-rebuild' | 'file-updated' | 'file-removed' | 'diagnostics-updated';
  fileUri?: string;
  affectedNodeIds?: string[];
}
```

Implementation note:

- `WorkspaceIndexService` should be created as a process-wide singleton within the extension host
- The singleton should own the authoritative in-memory index
- UI-facing components subscribe through `onDidChangeIndex(...)`

## 7.3 Navigation Contract

```ts
export interface INavigationService {
  jumpToNode(nodeId: string): Promise<void>;
  revealNodeInTree(nodeId: string): Promise<void>;
  openRawXmlAtNode(nodeId: string): Promise<void>;
}
```

## 7.4 Graph Contract

```ts
export interface GraphQuery {
  rootNodeId: string;
  depth: number;
  relationTypes?: string[];
}

export interface GraphNode {
  id: string;
  label: string;
  type: string;
  module: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}
```

## 7.5 AR-Path Resolver Contract

```ts
export interface IArPathResolver {
  parse(path: string): ArPath;
  resolve(path: string): ArPathResolutionResult;
  resolveForReference(ref: ArxmlReference): ArPathResolutionResult;
}
```

## 8. Webview Interaction Model

## 8.1 Editor Layout

Main custom editor layout:

- Left column
- Right column

Left column tabs:

- `Current File`
- `Project View`

Right column panels:

- `Overview`
- `Properties`
- `Relations`
- `Metadata`
- `Mini Graph`

Optional bottom or side panels for phase 2:

- `AI Assistant`
- `Graph`
- `Diagnostics`
- `Raw XML Preview`

## 8.2 Frontend State Model

```ts
export interface EditorState {
  currentFileUri: string;
  selectedNodeId?: string;
  breadcrumb: BreadcrumbItem[];
  activeLeftTab: 'current-file' | 'project-view';
  currentFileTree: TreeNode[];
  projectModules: ProjectModuleSummary[];
  selectedNodeDetail?: NodeDetailDto;
  graphData?: GraphDto;
  diagnostics: DiagnosticDto[];
  loading: boolean;
}
```

## 8.3 Message Protocol

Requests from Webview to extension:

```ts
export type WebviewRequest =
  | { type: 'READY'; fileUri: string }
  | { type: 'GET_CURRENT_FILE_TREE'; fileUri: string }
  | { type: 'GET_PROJECT_VIEW' }
  | { type: 'SELECT_NODE'; nodeId: string }
  | { type: 'JUMP_TO_REFERENCE'; targetNodeId: string }
  | { type: 'OPEN_RAW_XML'; nodeId: string }
  | { type: 'GET_GRAPH'; nodeId: string; depth: number }
  | { type: 'ASK_AI'; prompt: string; nodeId?: string; scope: 'node' | 'file' | 'module' | 'workspace' };
```

Responses/events from extension to Webview:

```ts
export type ExtensionEvent =
  | { type: 'INIT_DATA'; payload: EditorInitDto }
  | { type: 'CURRENT_FILE_TREE'; payload: TreeNode[] }
  | { type: 'PROJECT_VIEW'; payload: ProjectModuleSummary[] }
  | { type: 'NODE_DETAIL'; payload: NodeDetailDto }
  | { type: 'GRAPH_DATA'; payload: GraphDto }
  | { type: 'DIAGNOSTICS'; payload: DiagnosticDto[] }
  | { type: 'INDEX_STATUS'; payload: { status: 'idle' | 'scanning' | 'parsing' | 'ready' | 'error' } }
  | { type: 'ERROR'; payload: { message: string } };
```

## 9. Key User Flows

## 9.1 Workspace Load

1. User opens workspace
2. Extension scans `*.arxml`
3. Index service parses files in background
4. Global indexes and references are built
5. Status bar and editor receive `ready` signal

## 9.2 Open ARXML

1. User opens an ARXML file
2. Custom editor is activated
3. Webview requests current file tree and project view
4. Extension sends normalized data
5. UI renders tree and detail panes

## 9.3 Select Node

1. User clicks a tree node
2. Webview sends `SELECT_NODE`
3. Extension returns detail and relations
4. UI updates right-side panels
5. Breadcrumb and mini-graph focus update in sync

## 9.4 Jump to Reference

1. User clicks a reference field
2. Extension resolves target node
3. Editor opens target file if needed
4. UI focuses target node in its tree/detail panel
5. Breadcrumb updates to reflect the new semantic location

## 9.5 File Change

1. User edits or external tool updates ARXML
2. Watcher triggers incremental re-parse
3. Index service updates only affected file and relations
4. Open editors receive refreshed data

## 10. Performance Strategy

ARXML workspaces can become large. Performance must be part of the baseline design.

Requirements:

- Do not block extension activation on full parse completion
- Parse files in background batches
- Cache file checksum and previous parse result
- Re-parse only changed files
- Update reference graph incrementally
- Use lightweight DTOs across Webview boundary

Recommended tactics:

- Keep parser stateless
- Store per-file parse results in memory cache
- Add optional disk cache in later phase
- Debounce rapid file change events
- Limit graph query depth by default
- Virtualize tree rendering if node count is high
- Use `xxhash` or `blake3` for file hashing instead of MD5
- Precompute reverse-reference indexes so incoming-reference queries stay fast

## 11. Error Handling Strategy

Error categories:

- XML syntax errors
- Unsupported ARXML patterns
- Unresolved references
- Duplicate identifiers
- Webview communication failures
- Partial index inconsistency during refresh

Behavior:

- One bad file must not break workspace index build
- Diagnostics should be attached to file and node when possible
- UI should show partial data with warnings rather than blank failure
- Commands should degrade gracefully if a target cannot be resolved

## 12. Testing Strategy

## 12.1 Unit Tests

- XML parser behavior
- Normalizer behavior
- Module classification
- Reference extraction and resolution
- Incremental index update behavior

## 12.2 Integration Tests

- Open workspace and scan files
- Open ARXML in custom editor
- Node selection to detail rendering
- Jump-to-reference across files
- File modification triggers refresh

## 12.3 Fixture Strategy

Create a `fixtures/` directory with:

- Simple single-file ARXML
- Multi-file cross-reference project
- Module-based split examples
- Broken reference examples
- Vendor-extension examples

## 13. Security and Reliability

- Treat all workspace XML as untrusted input
- Do not execute values extracted from XML
- Sanitize all Webview content
- Use CSP in Webview
- Keep message protocol typed and validated
- Avoid directly injecting raw XML snippets into HTML

## 14. Extensibility Plan

## 14.1 AI Assistant

Suggested capabilities:

- Explain current node
- Summarize current module
- Trace references
- Suggest likely misconfiguration points

Backend should supply context packs instead of raw full-file XML whenever possible:

```ts
export interface AiContextPack {
  scope: 'node' | 'file' | 'module' | 'workspace';
  rootNodeId?: string;
  nodes: NormalizedArxmlNode[];
  references: ArxmlReference[];
  diagnostics: ParseDiagnostic[];
}
```

Recommended evolution:

- Do not send raw XML directly to the model except as a fallback
- Prefer extracting a compact semantic subgraph around the user's question
- Build AI context from nodes, references, diagnostics, and inferred module flow rather than source text alone

## 14.1.1 GraphRAG Strategy

For AUTOSAR question answering, graph-based retrieval is preferred over raw XML chunking.

Recommended flow:

1. Parse user intent
2. Pick anchor nodes from current selection, semantic search, or explicit references
3. Traverse the semantic graph and AR-Path links with bounded depth
4. Extract a minimal subgraph containing relevant nodes, references, and diagnostics
5. Serialize that subgraph into compact JSON or DSL
6. Send the structured context with a fixed AUTOSAR-domain system prompt to the selected model

Suggested retrieval backends:

- MVP for AI: in-memory graph traversal over `WorkspaceIndex`
- Phase 2+: SQLite-backed semantic cache for larger workspaces
- Add a dedicated graph store only if local scale later proves it necessary

Suggested AI context shape:

```ts
export interface GraphRagContext {
  question: string;
  anchorNodeIds: string[];
  nodes: Array<{
    id: string;
    label: string;
    type: string;
    module: string;
    keyProperties: Record<string, string | number | boolean>;
  }>;
  edges: Array<{
    source: string;
    target: string;
    relation: string;
  }>;
  diagnostics: ParseDiagnostic[];
  narrativeHints?: string[];
}
```

Prompting guidance:

- Use a fixed AUTOSAR-domain system prompt
- Instruct the model to answer only from extracted semantic graph context
- Ask the model to separate facts, inferred links, and unresolved gaps
- Include unresolved references explicitly to reduce hallucination

## 14.2 Graph View

Recommended rollout:

- Phase 2A: Mermaid for local static relation previews
- Phase 2B: Cytoscape.js or React Flow for interactive graph exploration

Recommended default:

- Use Cytoscape.js as the primary interactive graph library in the Webview
- Keep Mermaid only for lightweight static previews or exported documentation-like snapshots
- Keep graph interaction bidirectionally synchronized with tree and detail selection

Minimal Webview integration example:

```ts
import cytoscape from 'cytoscape';

const cy = cytoscape({
  container: document.getElementById('graph')!,
  elements: [
    { data: { id: 'node-canif', label: 'CanIfChannel' } },
    { data: { id: 'node-can1', label: 'CanNode: CAN1' } },
    { data: { id: 'edge-1', source: 'node-canif', target: 'node-can1', label: 'ref' } },
  ],
  style: [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        'background-color': '#2563eb',
        color: '#111827',
        'text-valign': 'bottom',
      },
    },
    {
      selector: 'edge',
      style: {
        label: 'data(label)',
        width: 2,
        'curve-style': 'bezier',
        'target-arrow-shape': 'triangle',
      },
    },
  ],
  layout: { name: 'breadthfirst', directed: true, padding: 20 },
});

cy.on('tap', 'node', (event) => {
  const nodeId = event.target.id();
  vscode.postMessage({ type: 'SELECT_NODE', nodeId });
});
```

## 14.3 Editing

Editing should be added only after:

- Stable node identity
- Stable semantic-to-XML mapping
- Conflict handling strategy
- Validation-before-save pipeline

## 14.4 Parser Abstraction for Future Rust Migration

Parser implementation must be hidden behind an interface boundary so the current JavaScript implementation can later be replaced by a Rust-backed parser without changing upper layers.

Recommended structure:

```ts
export interface IParser {
  parseFile(fileUri: string, content: string): Promise<ArxmlFileParseResult>;
}

export class JsXmlParser implements IParser {
  async parseFile(fileUri: string, content: string): Promise<ArxmlFileParseResult> {
    // current TypeScript/XML implementation
    throw new Error('Not implemented');
  }
}

export class RustParser implements IParser {
  async parseFile(fileUri: string, content: string): Promise<ArxmlFileParseResult> {
    // future Rust/WASM/native bridge implementation
    throw new Error('Not implemented');
  }
}
```

Guidelines:

- Upper services depend on `IParser`, never a concrete parser class
- `parser/` directory should expose a factory or dependency injection entrypoint
- Normalizer/index/navigation layers remain parser-implementation agnostic

## 15. Milestones

## Milestone 0: Project Bootstrap

Deliverables:

- VSCode extension scaffold
- Webview scaffold
- Build and debug scripts
- Shared type definitions

Exit criteria:

- Extension launches
- Sample Webview opens from command

## Milestone 1: Parse and Index Foundation

Deliverables:

- Workspace scan
- XML parser
- Basic normalizer
- In-memory index service
- File watcher

Exit criteria:

- All ARXML files in sample project are parsed
- Index exposes nodes and references
- File changes refresh index

## Milestone 2: Custom Editor MVP

Deliverables:

- ARXML custom editor registration
- Current file tree
- Node detail panel
- Basic jump-to-reference
- Open raw XML action

Exit criteria:

- Opening ARXML shows semantic editor
- Selecting a node updates details
- Cross-file reference jump works

## Milestone 3: Project Aggregation View

Deliverables:

- Module-based aggregation
- Module summaries
- Project-wide search
- Reverse reference display

Exit criteria:

- Scattered configuration from multiple files is visible in unified views

## Milestone 4: Diagnostics and Stability

Deliverables:

- Missing reference diagnostics
- Duplicate identity diagnostics
- Error banners in UI
- Better refresh consistency

Exit criteria:

- Broken projects still render partial useful data
- Problems are visible and navigable

## Milestone 5: AI and Graph Phase

Deliverables:

- AI panel
- Context selection
- Local graph view
- Node-to-graph synchronization

Exit criteria:

- User can ask questions based on current node/file/module
- User can visualize local relationships

## 16. Backlog Recommendations

High-value backlog items:

- Semantic search bar
- Breadcrumb navigation
- Recently visited nodes
- Bookmarks
- Diff current node against previous baseline
- Export current graph as image
- Copy semantic path
- Pin multiple detail panels for comparison
- Trace path between two selected nodes
- Incoming-reference explorer
- Tree and graph bidirectional focus synchronization

## 17. Recommended First Sprint

Sprint goal:

Build the minimum end-to-end loop proving architecture viability.

Scope:

- Scaffold extension and Webview
- Register custom editor for `.arxml`
- Parse a simple ARXML fixture
- Build normalized node structure
- Render left tree and right detail panel
- Implement node selection roundtrip

Definition of done:

- A sample ARXML can be opened in custom editor
- Tree is shown on the left
- Clicking a node updates detail panel on the right
- Architecture supports future project-wide index expansion

## 18. Open Design Decisions

These decisions should be finalized before implementation deepens:

- Which XML parser library to adopt
- Which graph library to adopt for phase 2
- Whether to use React only or React plus a UI kit
- How much AUTOSAR schema awareness to encode in normalizer vs adapters vs mapping dictionaries
- Whether to persist index cache to disk in phase 1 or later
- Whether to support raw XML side-by-side or command-only mode

## 18.1 AUTOSAR Version and Schema Strategy

AUTOSAR versions such as `4.2.2`, `4.4.0`, `R19-11`, and vendor-derived variants may differ in tag hierarchy and naming conventions. Hardcoding every variation into imperative adapter code will become expensive.

Recommended strategy:

- Keep a stable normalization pipeline
- Introduce version-aware mapping dictionaries for path extraction, module detection, and reference field rules
- Reserve imperative schema adapters for exceptional vendor-specific or deeply irregular cases

Suggested shape:

```ts
export interface SchemaMappingProfile {
  schemaVersion: string;
  moduleMatchers: Record<string, string[]>;
  pathRules: Record<string, string[]>;
  referenceRules: Record<string, ReferenceRule[]>;
}

export interface ReferenceRule {
  sourceType: string;
  sourceField: string;
  relationType: ArxmlReference['relationType'];
  destTypeHint?: string;
}
```

Guideline:

- Prefer declarative mapping dictionaries first
- Fall back to adapter code only when a version or vendor pattern cannot be expressed declaratively
- Store schema version detection result in parse metadata and expose it in diagnostics and node meta when useful

## 19. Recommended Decision Summary

Recommended defaults:

- Language: TypeScript
- Extension API: VSCode Custom Editor API
- Webview UI: React + TypeScript
- State: Zustand
- XML parser: `fast-xml-parser` for MVP
- Graph: Cytoscape.js for interactive graph, Mermaid for lightweight static previews
- Test runner: Vitest for unit, VSCode extension test harness for integration

## 20. Immediate Next Outputs

The next practical artifacts to produce from this document are:

1. Type definitions package for backend and Webview
2. Extension/Webview scaffold
3. Parser and index service interface stubs
4. Message protocol implementation
5. Sample fixture set for early development
