import { IParser } from './parser';
import { JsXmlParser } from './jsXmlParser';
import { loadAutosarDataAddon } from '../../native/autosarDataAddon';
import { NativeAutosarParser } from './nativeAutosarParser';

export function createDefaultParser(): IParser {
  if (loadAutosarDataAddon()) {
    return new NativeAutosarParser();
  }

  return new JsXmlParser();
}
