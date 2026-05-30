import * as fs from 'fs';
import * as path from 'path';

export interface NativeAutosarAttribute {
  name: string;
  value: string;
}

export interface NativeAutosarElement {
  depth: number;
  element_name: string;
  item_name?: string;
  path?: string;
  character_data?: string;
  attributes: NativeAutosarAttribute[];
}

export interface NativeAutosarParseResult {
  filename: string;
  strict: boolean;
  elements: NativeAutosarElement[];
  warnings: string[];
}

interface NativeAutosarAddon {
  checkArxmlBuffer(content: string): boolean;
  parseArxml(content: string, filename: string, strict?: boolean): string;
}

let cachedAddon: NativeAutosarAddon | undefined;
let didTryLoad = false;

export function loadAutosarDataAddon(): NativeAutosarAddon | undefined {
  if (didTryLoad) {
    return cachedAddon;
  }

  didTryLoad = true;
  cachedAddon = tryLoadAutosarDataAddon();
  return cachedAddon;
}

export function parseArxmlWithAutosarData(
  content: string,
  filename: string,
  strict = false
): NativeAutosarParseResult {
  const addon = loadAutosarDataAddon();
  if (!addon) {
    throw new Error('autosar-data native addon is not available. Run npm run build:native first.');
  }

  return JSON.parse(addon.parseArxml(content, filename, strict)) as NativeAutosarParseResult;
}

function tryLoadAutosarDataAddon(): NativeAutosarAddon | undefined {
  const directRequire = tryRequire('autosar-data-node');
  if (directRequire) {
    return directRequire;
  }

  for (const directory of candidateNativeDirectories()) {
    const addon = tryRequireFromDirectory(directory);
    if (addon) {
      return addon;
    }
  }

  return undefined;
}

function candidateNativeDirectories(): string[] {
  const extensionRoot = path.resolve(__dirname, '..', '..', '..');
  return [
    extensionRoot,
    path.join(extensionRoot, 'native', 'autosar-data-node'),
    path.join(extensionRoot, 'native', 'autosar-data-node', 'target', 'release'),
    path.join(extensionRoot, 'native', 'autosar-data-node', 'target', 'debug'),
  ];
}

function tryRequireFromDirectory(directory: string): NativeAutosarAddon | undefined {
  if (!fs.existsSync(directory)) {
    return undefined;
  }

  const directCandidates = [
    path.join(directory, `index.${process.platform}-${process.arch}.node`),
    path.join(directory, 'autosar_data_node.node'),
    path.join(directory, 'index.node'),
  ];

  for (const candidate of directCandidates) {
    const addon = tryRequire(candidate);
    if (addon) {
      return addon;
    }
  }

  for (const entry of fs.readdirSync(directory)) {
    if (entry.endsWith('.node')) {
      const addon = tryRequire(path.join(directory, entry));
      if (addon) {
        return addon;
      }
    }
  }

  return undefined;
}

function tryRequire(modulePath: string): NativeAutosarAddon | undefined {
  try {
    return require(modulePath) as NativeAutosarAddon;
  } catch {
    return undefined;
  }
}
