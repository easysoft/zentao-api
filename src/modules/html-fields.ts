import type { ModuleAction } from '../types/module.js';
import { isRecord } from '../utils/object.js';

export const HTML_DESCRIPTION_MARKER = '(HTML)';

/** 历史说明的结尾标记和显式 textType 均可声明 HTML 字段。 */
export function isHtmlField(description?: string, textType?: unknown): boolean {
  return description?.endsWith(HTML_DESCRIPTION_MARKER) === true || textType === 'html';
}

/** 只有请求体 schema 的顶层字段参与 Markdown 渲染和附件处理。 */
export function getHtmlFields(action: ModuleAction): string[] {
  const properties = action.requestBody?.schema.properties;
  if (!isRecord(properties)) return [];
  return Object.keys(properties).filter(field => {
    const schema = properties[field];
    return isRecord(schema) && isHtmlField(
      typeof schema.description === 'string' ? schema.description : undefined, schema.textType,
    );
  });
}
