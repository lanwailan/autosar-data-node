import { ArxmlFileParseResult } from '../../protocol/dto';
import { parseArxmlWithAutosarData } from '../../native/autosarDataAddon';
import { IParser } from './parser';
import { JsXmlParser } from './jsXmlParser';

export class NativeAutosarParser implements IParser {
  private readonly fallbackParser = new JsXmlParser();

  async parseFile(fileUri: string, content: string): Promise<ArxmlFileParseResult> {
    const result = await this.fallbackParser.parseFile(fileUri, content);

    let nativeResult: ReturnType<typeof parseArxmlWithAutosarData>;
    try {
      nativeResult = parseArxmlWithAutosarData(content, fileUri, false);
    } catch (error) {
      result.diagnostics.push({
        id: `${fileUri}:autosar-data-error`,
        severity: 'error',
        code: 'XML_PARSE_ERROR',
        message: error instanceof Error ? error.message : String(error),
        fileUri,
      });
      return result;
    }

    result.diagnostics.push(
      ...nativeResult.warnings.map((warning, index) => ({
        id: `${fileUri}:autosar-data-warning:${index}`,
        severity: 'warning' as const,
        code: 'UNSUPPORTED_PATTERN' as const,
        message: warning,
        fileUri,
      }))
    );

    return result;
  }
}
