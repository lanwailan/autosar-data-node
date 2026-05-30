import * as vscode from 'vscode';

import { ArxmlCustomEditorProvider } from './editor/arxmlCustomEditorProvider';
import { createDefaultParser } from './services/parser/parserFactory';
import { WorkspaceScanner } from './services/workspace/workspaceScanner';
import { WorkspaceIndexService } from './services/index/workspaceIndexService';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const parser = createDefaultParser();
  const indexService = WorkspaceIndexService.getInstance(parser);
  const scanner = new WorkspaceScanner(indexService);

  context.subscriptions.push(indexService);
  context.subscriptions.push(scanner);

  await scanner.initialize();

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      ArxmlCustomEditorProvider.viewType,
      new ArxmlCustomEditorProvider(context, indexService),
      {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
        supportsMultipleEditorsPerDocument: true,
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('autosarArxml.rebuildIndex', async () => {
      await indexService.rebuildAll();
      vscode.window.showInformationMessage('AUTOSAR ARXML index rebuilt.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('autosarArxml.openPreview', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) {
        vscode.window.showWarningMessage('Open an ARXML file first.');
        return;
      }

      await vscode.commands.executeCommand('vscode.openWith', target, ArxmlCustomEditorProvider.viewType);
    })
  );
}

export function deactivate(): void {}

