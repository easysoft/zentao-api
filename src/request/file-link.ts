import { ZentaoError } from '../misc/errors.js';
import { createLink } from '../utils/link.js';
import { fileContext, lookupFile, type FileReferenceSource, type ResolveFileReferenceOptions } from './file-reference.js';

/** 用站点配置生成禅道页面链接。生成链接需要路由配置，无法跳过配置读取错误。 */
export interface CreateFileLinkOptions extends Omit<ResolveFileReferenceOptions, 'skipVersionCheckOnConfigError'> {
  /** 默认沿用输入链接的读取或下载方法，数字 ID 和文档图片默认使用 read。 */
  method?: 'read' | 'download';
  /** 返回站内路径。默认沿用 createLink 的全局设置，未设置时返回完整网址。 */
  relative?: boolean;
}

/**
 * 校验当前站点的附件并生成读取或下载链接。只查询文件信息和路由配置，不读取文件内容。
 * read 使用附件实际扩展名，download 使用 html 视图。输出不携带调用方的查询参数或登录凭据。
 * @throws {ZentaoError} 无法确认文件、读取链接缺少有效扩展名或路由配置不完整时抛错。
 */
export async function createFileLink(source: FileReferenceSource, options: CreateFileLinkOptions = {}): Promise<string> {
  const context = fileContext(source, options);
  const { ref, client, globals, transport } = context;
  const method = options.method ?? (ref.type === 'file' ? ref.method : undefined) ?? 'read';
  if (method !== 'read' && method !== 'download') {
    throw new ZentaoError('E_INVALID_PARAM', { param: 'method', value: String(method) });
  }
  const { timeout, insecure, signal } = transport;
  const serverConfig = await client.getZentaoConfig({ timeout, insecure, signal, forceRefresh: options.forceRefreshConfig });
  const version = options.forceRefreshConfig ? serverConfig.version : globals.version ?? serverConfig.version;
  const file = await lookupFile(context, version);
  const viewType = method === 'read' ? file.extension : 'html';
  if (!viewType || !/^[a-z0-9]{1,16}$/i.test(viewType)) {
    throw new ZentaoError('E_API_FAILED', { message: 'Missing or invalid file extension for a read link.' });
  }
  return createLink({ server: client.siteUrl, serverConfig }, {
    moduleName: 'file', methodName: method, vars: `fileID=${file.fileID}`, viewType, relative: options.relative,
  });
}
