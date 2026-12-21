import { ZentaoError } from '../misc/errors.js';
import { getGlobalOptions } from '../misc/global-options.js';
import type { DataRecord, RequestOptions, ResponseData } from '../types/index.js';
import { parseFileReference, type ParsedFileReference, type ParsedFileUrl } from '../url.js';
import { fileNumber, isDocumentGid } from '../utils/file-url.js';
import { findHtmlImages } from '../utils/html.js';
import { isRecord } from '../utils/object.js';
import { requestInternal } from './index.js';
import { getImageContentType, inferContentType } from './prepare-body.js';
import { resolveRequestVersion } from './version.js';

/** ID、链接或本地解析结果。传入已解析的引用时，ID 均属于当前客户端的站点。 */
export type FileReferenceSource = string | number | ParsedFileReference | ParsedFileUrl;

/** 附件查询选项。版本检查、超时和助手标记沿用高阶请求的默认值。 */
export interface ResolveFileReferenceOptions extends Pick<RequestOptions,
  'client' | 'timeout' | 'insecure' | 'actionAssistant' | 'forceRefreshConfig' | 'skipVersionCheckOnConfigError'
> {
  /** 已取得的 doc/get 数据。指定 id 时须与图片地址中的文档一致。提供 html 可省去重新获取文档的请求。 */
  document?: DataRecord;
  /** 取消配置探测及后续请求。 */
  signal?: AbortSignal;
}

/** 已核对附件 ID 和文档图片归属的元数据。省略服务端存储路径。 */
export interface ResolvedFileReference {
  fileID: number;
  /** 建议文件名。保留标题的末级名称，必要时补上扩展名。 */
  filename: string;
  /** 根据扩展名推断，未知类型为 application/octet-stream。 */
  contentType: string;
  title?: string;
  extension?: string;
  /** 服务端声明的字节数。 */
  size?: number;
  objectType?: string;
  objectID?: number;
  gid?: string;
}

function parseSource(source: FileReferenceSource, site: string): ParsedFileReference | undefined {
  if (typeof source === 'number' || typeof source === 'string') return parseFileReference(source, site);
  if (!source || typeof source !== 'object') return;
  if ('type' in source && source.type === 'documentImage') {
    const docID = fileNumber(source.docID);
    if (docID && isDocumentGid(source.gid)) return { type: 'documentImage', docID, gid: source.gid };
    return;
  }
  if ('type' in source && source.type !== 'file') return;
  const fileID = fileNumber(source.fileID);
  if (!fileID || (source.method !== undefined && source.method !== 'read' && source.method !== 'download')) return;
  return { type: 'file', fileID, method: source.method, extension: source.extension };
}

/** @internal Validate against the selected client before making even a configuration request. */
export function fileContext(source: FileReferenceSource, options: ResolveFileReferenceOptions) {
  const globals = getGlobalOptions();
  const client = options.client ?? globals.client;
  if (!client) throw new ZentaoError('E_NO_GLOBAL_CLIENT');
  const ref = parseSource(source, client.siteUrl);
  if (!ref) throw new ZentaoError('E_INVALID_PARAM', { param: 'source', value: 'invalid file reference' });
  const document = options.document;
  if (ref.type === 'documentImage' && document?.id !== undefined && fileNumber(document.id) !== ref.docID) {
    throw new ZentaoError('E_FILE_REFERENCE_MISMATCH');
  }
  const transport = {
    timeout: options.timeout ?? globals.timeout,
    insecure: options.insecure ?? globals.insecure,
    actionAssistant: options.actionAssistant ?? globals.actionAssistant,
    signal: options.signal,
  };
  return { ref, client, document, globals, transport };
}

type FileContext = ReturnType<typeof fileContext>;
type DocumentImage = Extract<ParsedFileReference, { type: 'documentImage' }>;

function matchesImage(file: unknown, ref: DocumentImage): file is DataRecord {
  return isRecord(file) && file.objectType === 'doc' && fileNumber(file.objectID) === ref.docID
    && file.gid === ref.gid && fileNumber(file.id) !== undefined;
}

function imageTitle(html: string, site: string, image: DocumentImage): string | undefined {
  for (const { src, alt } of findHtmlImages(html)) {
    if (!alt?.trim()) continue;
    const ref = parseFileReference(src, site);
    if (ref?.type === 'documentImage' && ref.docID === image.docID && ref.gid === image.gid) return alt;
  }
}

function nonnegative(value: unknown): number | undefined {
  return value === 0 || value === '0' ? 0 : fileNumber(value);
}

function metadata(file: DataRecord): ResolvedFileReference {
  const fileID = fileNumber(file.id);
  if (!fileID) throw new ZentaoError('E_FILE_REFERENCE_MISMATCH');
  const title = typeof file.title === 'string' ? file.title : undefined;
  const name = title?.split(/[\\/]/).pop()?.replace(/\p{Cc}/gu, '').trim();
  let filename = name && !/^\.+$/.test(name) ? name : String(fileID);
  const suffix = /\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase();
  const declared = typeof file.extension === 'string' ? /^\.?([a-z0-9]+)$/i.exec(file.extension.trim()) : null;
  const extension = declared?.[1].toLowerCase() ?? suffix;
  if (extension && suffix !== extension) filename += '.' + extension;
  const result: ResolvedFileReference = {
    fileID, filename, contentType: (extension && getImageContentType(extension)) || inferContentType(filename),
  };
  if (title) result.title = title;
  if (extension) result.extension = extension;
  const size = nonnegative(file.size);
  const objectID = nonnegative(file.objectID);
  if (size !== undefined) result.size = size;
  if (objectID !== undefined) result.objectID = objectID;
  if (typeof file.objectType === 'string' && file.objectType) result.objectType = file.objectType;
  if (typeof file.gid === 'string' && file.gid) result.gid = file.gid;
  return result;
}

/** @internal All lookups in an operation use the same client and version check. */
export async function lookupFile(context: FileContext, version: string | null): Promise<ResolvedFileReference> {
  const { ref, client, transport, document } = context;
  const requestOptions = { client, ...transport, throwOnFail: true };
  const state = { version, signal: transport.signal };
  // Some v2 routers pass encoded Base64 padding (%3D) literally to the decoder.
  const params = ref.type === 'file' ? { fileID: ref.fileID } : {
    fileID: btoa('g-' + ref.gid).replace(/=+$/, ''), objectType: 'doc', objectID: ref.docID,
  };
  const { data } = await requestInternal('file/get', params, requestOptions, state) as ResponseData<DataRecord>;
  if (ref.type === 'file') {
    if (!data || fileNumber(data.id) !== ref.fileID) throw new ZentaoError('E_FILE_REFERENCE_MISMATCH');
    return metadata(data);
  }
  if (matchesImage(data, ref)) return metadata(data);

  // Copies can share a GID. Only the target document's matching image may supply the title.
  let html = document?.html;
  if (typeof html !== 'string') {
    const doc = await requestInternal('doc/get', { docID: ref.docID }, {
      ...requestOptions, pick: ['id', 'html'],
    }, state) as ResponseData<DataRecord>;
    if (doc.data?.id !== undefined && fileNumber(doc.data.id) !== ref.docID) throw new ZentaoError('E_FILE_REFERENCE_MISMATCH');
    html = doc.data?.html;
  }
  const title = typeof html === 'string' && imageTitle(html, client.siteUrl, ref);
  if (title) {
    const scoped = await client.request<DataRecord>('/files/0', {
      ...transport,
      query: { objectType: 'doc', objectID: ref.docID, extra: 'editor', title: btoa(encodeURIComponent(title)) },
    });
    if (scoped?.status === 'fail' || scoped?.result === 'fail') {
      throw new ZentaoError('E_API_FAILED', { message: 'Document image lookup failed.' });
    }
    if (matchesImage(scoped?.data, ref)) return metadata(scoped.data);
  }
  throw new ZentaoError('E_FILE_REFERENCE_MISMATCH');
}

/**
 * 按附件 ID、链接或协同文档图片引用查询当前站点的文件信息，不读取文件内容。
 * 文档复制后 GID 可能重复，先核对文档和 GID，必要时按目标文档内的图片标题查询并再次核对。
 * @throws {ZentaoError} 无效引用抛出 E_INVALID_PARAM，无法确认文件归属抛出 E_FILE_REFERENCE_MISMATCH。
 */
export async function resolveFileReference(
  source: FileReferenceSource,
  options: ResolveFileReferenceOptions = {},
): Promise<ResolvedFileReference> {
  const context = fileContext(source, options);
  const version = await resolveRequestVersion({ ...options, client: context.client }, context.globals);
  return lookupFile(context, version);
}
