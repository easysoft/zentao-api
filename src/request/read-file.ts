import { ZentaoError } from '../misc/errors.js';
import { assertSupportedVersion } from '../misc/zentao-version.js';
import { getModuleAction } from '../modules/query.js';
import {
  fileContext, lookupFile, type FileReferenceSource, type ResolveFileReferenceOptions, type ResolvedFileReference,
} from './file-reference.js';
import { requestInternal } from './index.js';
import { resolveRequestVersion } from './version.js';

/** 文件内容的返回格式。 */
export type FileResponseType = 'arrayBuffer' | 'blob' | 'base64' | 'response';

/** 读取任意附件，支持与 {@link resolveFileReference} 相同的文档和传输选项。 */
export interface ReadFileOptions extends ResolveFileReferenceOptions {
  /** 默认 arrayBuffer。base64 返回纯文本。response 保留未消费的原始响应，调用方负责读完或取消。 */
  responseType?: FileResponseType;
}

/** 已核对的附件元数据及指定格式的内容。 */
export interface FileContent<T extends FileResponseType = FileResponseType> extends ResolvedFileReference {
  data: T extends 'base64' ? string : T extends 'blob' ? Blob : T extends 'response' ? Response : ArrayBuffer;
}

/**
 * 读取当前站点的附件或协同文档图片。先校验 file/read 的版本要求，再解析归属并按数字 ID 读取内容。
 * @param source - 文件 ID、禅道链接或解析后的引用。
 * @param options - 指定返回格式、客户端、已有文档或取消信号等。
 * @returns 文件元数据和内容。选择 response 时，data 为原始 Response，超时和取消信号持续控制响应体。
 * @throws {ZentaoError} 引用无效、归属不符、版本不支持、请求失败或取消时抛出相应错误。
 */
export function readFile(source: FileReferenceSource, options?: ReadFileOptions & { responseType?: 'arrayBuffer' }): Promise<FileContent<'arrayBuffer'>>;
export function readFile<T extends FileResponseType>(source: FileReferenceSource, options: ReadFileOptions & { responseType: T }): Promise<FileContent<T>>;
export function readFile(source: FileReferenceSource, options?: ReadFileOptions): Promise<FileContent>;
export async function readFile(source: FileReferenceSource, options: ReadFileOptions = {}): Promise<FileContent> {
  const { responseType = 'arrayBuffer' } = options;
  if (responseType !== 'arrayBuffer' && responseType !== 'base64' && responseType !== 'blob' && responseType !== 'response') {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'responseType', value: String(responseType) });
  }
  const context = fileContext(source, options);
  const { client, transport, globals } = context;
  const action = getModuleAction('file', 'read');
  if (!action) throw new ZentaoError('E_INVALID_ACTION', { module: 'file', action: 'read' });
  const version = await resolveRequestVersion({ ...options, client }, globals);
  assertSupportedVersion(version, action.minVersion, 'file/read');
  const file = await lookupFile(context, version);
  const data = await requestInternal('file/read', {
    fileID: file.fileID, stream: responseType === 'base64' ? 1 : 0,
  }, { client, ...transport, raw: true }, {
    version, signal: transport.signal, responseType: responseType === 'base64' ? 'text' : responseType,
  });
  if (responseType === 'response' && data instanceof Response) return { ...file, data };
  if (responseType === 'blob' && data instanceof Blob) {
    // The read endpoint often sends a generic MIME type for non-image attachments.
    return { ...file, data: data.type === file.contentType ? data : data.slice(0, data.size, file.contentType) };
  }
  if ((responseType === 'arrayBuffer' && data instanceof ArrayBuffer) || (responseType === 'base64' && typeof data === 'string')) {
    return { ...file, data };
  }
  throw new ZentaoError('E_API_FAILED', { message: 'Unexpected file/read response type.' });
}
