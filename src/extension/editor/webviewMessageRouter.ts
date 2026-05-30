import * as vscode from 'vscode';

import { ExtensionEvent, WebviewRequest } from '../protocol/messages';

export type WebviewRequestHandler = (
  message: WebviewRequest,
  panel: vscode.WebviewPanel
) => Promise<void> | void;

export class WebviewMessageRouter {
  constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly handler: WebviewRequestHandler
  ) {}

  attach(): vscode.Disposable {
    return this.panel.webview.onDidReceiveMessage(async (message: WebviewRequest) => {
      await this.handler(message, this.panel);
    });
  }

  postMessage(message: ExtensionEvent): Thenable<boolean> {
    return this.panel.webview.postMessage(message);
  }
}

