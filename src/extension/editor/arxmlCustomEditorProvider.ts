import * as vscode from 'vscode';

import { BreadcrumbItem, EditorInitDto, GraphDto, NodeDetailDto, TreeNodeDto } from '../protocol/dto';
import { ExtensionEvent, WebviewRequest } from '../protocol/messages';
import { NavigationService } from '../services/navigation/navigationService';
import { WorkspaceIndexService } from '../services/index/workspaceIndexService';
import { WebviewMessageRouter } from './webviewMessageRouter';

export class ArxmlCustomEditorProvider implements vscode.CustomReadonlyEditorProvider {
  static readonly viewType = 'autosarArxml.editor';

  private readonly navigationService: NavigationService;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly indexService: WorkspaceIndexService
  ) {
    this.navigationService = new NavigationService(indexService);
  }

  async openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): Promise<vscode.CustomDocument> {
    return {
      uri,
      dispose: () => {},
    };
  }

  async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
    };
    webviewPanel.webview.html = this.getHtml(webviewPanel.webview, document.uri);

    const router = new WebviewMessageRouter(webviewPanel, async (message) => {
      await this.handleMessage(message, webviewPanel, document.uri);
    });

    const subscriptions: vscode.Disposable[] = [
      router.attach(),
      this.indexService.onDidChangeStatus((state) => {
        void router.postMessage({
          type: 'INDEX_STATUS',
          payload: { status: state.status },
        });
      }),
      this.indexService.onDidChangeIndex(() => {
        void this.pushInitData(router, document.uri);
      }),
    ];

    webviewPanel.onDidDispose(() => {
      vscode.Disposable.from(...subscriptions).dispose();
    });

    await this.pushInitData(router, document.uri);
  }

  private async handleMessage(
    message: WebviewRequest,
    panel: vscode.WebviewPanel,
    fileUri: vscode.Uri
  ): Promise<void> {
    const post = (event: ExtensionEvent) => panel.webview.postMessage(event);

    switch (message.type) {
      case 'READY':
        await this.pushInitData(undefined, fileUri, panel);
        break;
      case 'GET_CURRENT_FILE_TREE':
        await post({ type: 'CURRENT_FILE_TREE', payload: this.buildTree(fileUri.toString()) });
        break;
      case 'GET_PROJECT_VIEW':
        await post({ type: 'PROJECT_VIEW', payload: this.indexService.getProjectModules() });
        break;
      case 'SELECT_NODE': {
        const detail = this.buildNodeDetail(message.nodeId);
        if (detail) {
          await post({ type: 'NODE_DETAIL', payload: detail });
          await post({ type: 'GRAPH_DATA', payload: this.buildMiniGraph(message.nodeId) });
        }
        break;
      }
      case 'JUMP_TO_REFERENCE':
        await this.navigationService.jumpToNode(message.targetNodeId);
        break;
      case 'OPEN_RAW_XML':
        await this.navigationService.openRawXmlAtNode(message.nodeId);
        break;
      case 'GET_GRAPH':
        await post({ type: 'GRAPH_DATA', payload: this.buildMiniGraph(message.nodeId) });
        break;
      default:
        await post({ type: 'ERROR', payload: { message: 'Unsupported message' } });
    }
  }

  private async pushInitData(
    router?: WebviewMessageRouter,
    fileUri?: vscode.Uri,
    panel?: vscode.WebviewPanel
  ): Promise<void> {
    const targetFile = fileUri;
    if (!targetFile) {
      return;
    }

    const nodes = this.indexService.getNodesByFile(targetFile.toString());
    const firstNode = nodes[0];
    const payload: EditorInitDto = {
      fileUri: targetFile.toString(),
      title: targetFile.path.split('/').pop() ?? 'ARXML',
      indexStatus: this.indexService.getState().status,
      currentFileTree: this.buildTree(targetFile.toString()),
      projectModules: this.indexService.getProjectModules(),
      selectedNodeDetail: firstNode ? this.buildNodeDetail(firstNode.id) : undefined,
      diagnostics: this.indexService.getDiagnostics(targetFile.toString()),
      graph: firstNode ? this.buildMiniGraph(firstNode.id) : undefined,
      breadcrumb: firstNode ? this.buildBreadcrumb(firstNode.id) : [],
    };

    if (router) {
      await router.postMessage({ type: 'INIT_DATA', payload });
      return;
    }

    if (panel) {
      await panel.webview.postMessage({ type: 'INIT_DATA', payload });
    }
  }

  private buildTree(fileUri: string): TreeNodeDto[] {
    const nodes = this.indexService.getNodesByFile(fileUri);
    const nodeMap = new Map(nodes.map((node) => [node.id, node]));
    const childIdSet = new Set<string>();

    for (const node of nodes) {
      for (const childId of node.childIds) {
        if (nodeMap.has(childId)) {
          childIdSet.add(childId);
        }
      }
    }

    const toTree = (nodeId: string): TreeNodeDto | undefined => {
      const node = nodeMap.get(nodeId);
      if (!node) {
        return undefined;
      }

      return {
        id: node.id,
        label: node.displayName,
        type: node.type,
        children: node.childIds
          .map((childId) => toTree(childId))
          .filter((entry): entry is TreeNodeDto => Boolean(entry)),
      };
    };

    return nodes
      .filter((node) => !childIdSet.has(node.id))
      .map((node) => toTree(node.id))
      .filter((entry): entry is TreeNodeDto => Boolean(entry));
  }

  private buildNodeDetail(nodeId: string): NodeDetailDto | undefined {
    const node = this.indexService.getNode(nodeId);
    if (!node) {
      return undefined;
    }

    const properties = Object.entries(node.attributes).map(([key, value]) => ({
      key,
      value: JSON.stringify(value),
    }));

    return {
      id: node.id,
      displayName: node.displayName,
      type: node.type,
      module: node.module,
      semanticPath: node.semanticPath,
      fileUri: node.fileUri,
      properties,
      outgoingRelations: this.indexService.getOutgoingReferences(node.id).map((ref) => ({
        referenceId: ref.id,
        label: `${ref.sourceField} -> ${ref.targetRef}`,
        targetNodeId: ref.targetNodeId,
        resolved: ref.resolved,
      })),
      incomingRelations: this.indexService.getIncomingReferences(node.id).map((ref) => ({
        referenceId: ref.id,
        label: `${ref.sourceNodeId} -> ${ref.sourceField}`,
        targetNodeId: ref.sourceNodeId,
        resolved: ref.resolved,
      })),
    };
  }

  private buildMiniGraph(nodeId: string): GraphDto {
    const node = this.indexService.getNode(nodeId);
    if (!node) {
      return { nodes: [], edges: [] };
    }

    const outgoing = this.indexService.getOutgoingReferences(nodeId);
    const nodes = [
      {
        id: node.id,
        label: node.displayName,
        type: node.type,
        module: node.module,
      },
    ];

    const edges = outgoing.map((ref) => ({
      id: ref.id,
      source: node.id,
      target: ref.targetNodeId ?? ref.id,
      label: ref.sourceField,
    }));

    for (const ref of outgoing) {
      const targetNode = ref.targetNodeId ? this.indexService.getNode(ref.targetNodeId) : undefined;
      if (targetNode) {
        nodes.push({
          id: targetNode.id,
          label: targetNode.displayName,
          type: targetNode.type,
          module: targetNode.module,
        });
      }
    }

    return { nodes, edges };
  }

  private buildBreadcrumb(nodeId: string): BreadcrumbItem[] {
    const node = this.indexService.getNode(nodeId);
    if (!node) {
      return [];
    }

    return node.semanticPath
      .split('/')
      .filter(Boolean)
      .map((segment, index, all) => ({
        id: `${node.id}#crumb-${index}`,
        label: index === 0 ? `${node.fileUri.split('/').pop() ?? 'file'}` : all[index],
      }));
  }

  private getHtml(webview: vscode.Webview, fileUri: vscode.Uri): string {
    const nonce = String(Date.now());
    const initialFileUri = fileUri.toString();

    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AUTOSAR ARXML Editor</title>
    <style>
      :root {
        color-scheme: light dark;
        --bg: #0f172a;
        --panel: #111827;
        --panel-alt: #1f2937;
        --border: #334155;
        --text: #e5e7eb;
        --muted: #94a3b8;
        --accent: #38bdf8;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: ui-sans-serif, system-ui, sans-serif;
        background: linear-gradient(180deg, #0f172a 0%, #111827 100%);
        color: var(--text);
      }
      .shell {
        display: grid;
        grid-template-columns: 320px 1fr;
        height: 100vh;
      }
      .sidebar, .content {
        padding: 16px;
      }
      .sidebar {
        border-right: 1px solid var(--border);
        background: rgba(15, 23, 42, 0.8);
      }
      .content {
        display: grid;
        grid-template-rows: auto auto 1fr 220px;
        gap: 12px;
      }
      .card {
        background: rgba(17, 24, 39, 0.84);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 12px;
      }
      .tabs {
        display: flex;
        gap: 8px;
        margin-bottom: 12px;
      }
      .tab {
        border: 1px solid var(--border);
        background: transparent;
        color: var(--text);
        border-radius: 999px;
        padding: 6px 10px;
        cursor: pointer;
      }
      .tree-item, .relation-item, .property-item, .module-item, .crumb {
        padding: 8px 10px;
        border-radius: 8px;
        background: rgba(30, 41, 59, 0.5);
        margin-bottom: 8px;
      }
      .tree-item {
        cursor: pointer;
      }
      .title {
        font-size: 18px;
        font-weight: 700;
      }
      .muted {
        color: var(--muted);
      }
      .breadcrumbs {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .grid-two {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      pre {
        white-space: pre-wrap;
        word-break: break-word;
        margin: 0;
      }
    </style>
  </head>
  <body>
    <div id="app" class="shell">
      <aside class="sidebar">
        <div class="tabs">
          <button class="tab" id="tab-current">Current File</button>
          <button class="tab" id="tab-project">Project View</button>
        </div>
        <div class="card">
          <div class="title">Nodes</div>
          <div id="tree"></div>
        </div>
        <div class="card" style="margin-top: 12px;">
          <div class="title">Modules</div>
          <div id="modules"></div>
        </div>
      </aside>
      <main class="content">
        <div class="card">
          <div class="title" id="node-title">AUTOSAR ARXML Explorer</div>
          <div class="muted" id="status-line">Loading index...</div>
        </div>
        <div class="card">
          <div class="breadcrumbs" id="breadcrumbs"></div>
        </div>
        <div class="grid-two">
          <section class="card">
            <div class="title">Properties</div>
            <div id="properties"></div>
          </section>
          <section class="card">
            <div class="title">Relations</div>
            <div id="relations"></div>
          </section>
        </div>
        <section class="card">
          <div class="title">Mini Graph</div>
          <pre id="graph" class="muted">Graph view placeholder</pre>
        </section>
      </main>
    </div>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      const state = {
        selectedNodeId: undefined,
      };

      const treeEl = document.getElementById('tree');
      const modulesEl = document.getElementById('modules');
      const propertiesEl = document.getElementById('properties');
      const relationsEl = document.getElementById('relations');
      const graphEl = document.getElementById('graph');
      const titleEl = document.getElementById('node-title');
      const statusLineEl = document.getElementById('status-line');
      const breadcrumbsEl = document.getElementById('breadcrumbs');

      function renderTree(nodes) {
        treeEl.innerHTML = '';
        nodes.forEach((node) => {
          const item = document.createElement('div');
          item.className = 'tree-item';
          item.textContent = node.label + ' (' + node.type + ')';
          item.onclick = () => {
            state.selectedNodeId = node.id;
            vscode.postMessage({ type: 'SELECT_NODE', nodeId: node.id });
          };
          treeEl.appendChild(item);
        });
      }

      function renderModules(modules) {
        modulesEl.innerHTML = '';
        modules.forEach((module) => {
          const item = document.createElement('div');
          item.className = 'module-item';
          item.textContent = module.module + ': ' + module.nodeCount;
          modulesEl.appendChild(item);
        });
      }

      function renderDetail(detail) {
        titleEl.textContent = detail.displayName;
        propertiesEl.innerHTML = '';
        detail.properties.forEach((property) => {
          const item = document.createElement('div');
          item.className = 'property-item';
          item.textContent = property.key + ': ' + property.value;
          propertiesEl.appendChild(item);
        });

        relationsEl.innerHTML = '';
        [...detail.outgoingRelations, ...detail.incomingRelations].forEach((relation) => {
          const item = document.createElement('div');
          item.className = 'relation-item';
          item.textContent = relation.label + (relation.resolved ? '' : ' [unresolved]');
          if (relation.targetNodeId) {
            item.onclick = () => vscode.postMessage({ type: 'JUMP_TO_REFERENCE', targetNodeId: relation.targetNodeId });
          }
          relationsEl.appendChild(item);
        });
      }

      function renderBreadcrumb(items) {
        breadcrumbsEl.innerHTML = '';
        items.forEach((item) => {
          const el = document.createElement('div');
          el.className = 'crumb';
          el.textContent = item.label;
          breadcrumbsEl.appendChild(el);
        });
      }

      window.addEventListener('message', (event) => {
        const message = event.data;
        switch (message.type) {
          case 'INIT_DATA':
            renderTree(message.payload.currentFileTree);
            renderModules(message.payload.projectModules);
            renderBreadcrumb(message.payload.breadcrumb || []);
            if (message.payload.selectedNodeDetail) {
              renderDetail(message.payload.selectedNodeDetail);
            }
            if (message.payload.graph) {
              graphEl.textContent = JSON.stringify(message.payload.graph, null, 2);
            }
            statusLineEl.textContent = 'Index status: ' + message.payload.indexStatus;
            break;
          case 'CURRENT_FILE_TREE':
            renderTree(message.payload);
            break;
          case 'PROJECT_VIEW':
            renderModules(message.payload);
            break;
          case 'NODE_DETAIL':
            renderDetail(message.payload);
            break;
          case 'GRAPH_DATA':
            graphEl.textContent = JSON.stringify(message.payload, null, 2);
            break;
          case 'INDEX_STATUS':
            statusLineEl.textContent = 'Index status: ' + message.payload.status;
            break;
          case 'ERROR':
            statusLineEl.textContent = message.payload.message;
            break;
        }
      });

      vscode.postMessage({ type: 'READY', fileUri: ${JSON.stringify(initialFileUri)} });
    </script>
  </body>
</html>`;
  }
}
