/** @internal 解析带安装目录的站点地址，兼容 API v2 根地址。 */
export function tryNormalizeSiteUrl(baseUrl: string): string | undefined {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  const siteUrl = trimmed.replace(/\/api\.php\/v2$/i, '');
  let parsed: URL;
  try {
    parsed = new URL(siteUrl);
  } catch {
    return undefined;
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.search || parsed.hash) {
    return undefined;
  }

  return parsed.toString().replace(/\/+$/, '');
}

/** 禅道附件页面路由。只有路径式 read 链接提供文件后缀。 */
export interface ParsedFileUrl {
  fileID: number;
  method: 'read' | 'download';
  /** 小写后缀，不含点。查询路由的视图参数不代表文件格式。 */
  extension?: string;
}

type FileUrlMode = 'fileUrl' | 'imageSrc' | 'strict';

function fileQueryParams(url: URL, mode: FileUrlMode): URLSearchParams {
  if (mode === 'imageSrc') return url.searchParams;
  const search = url.search.replace(mode === 'strict' ? /&amp;/gi : /&amp;/g, '&');
  return search === url.search ? url.searchParams : new URLSearchParams(search);
}

/** @internal HTML src values are already entity-decoded and only identify read routes. */
export function parseFileRoute(url: string, siteUrl: string | undefined, source: FileUrlMode): ParsedFileUrl | undefined {
  const src = typeof url === 'string' ? url.trim() : '';
  // Keep the existing URL helpers' restriction to backslashes and ASCII control characters.
  if (!src || src.includes('\\') || /[^\u0020-\uFFFF]/.test(src)) return undefined;

  let parsed: URL;
  try {
    let base = 'https://zentao.invalid/';
    if (/^(?:https?:)?\/\//i.test(src)) {
      const site = siteUrl && tryNormalizeSiteUrl(siteUrl);
      if (!site) return undefined;
      base = `${site}/`;
    } else if (/^[a-z][a-z\d+.-]*:/i.test(src)) {
      return undefined;
    }
    parsed = new URL(src, base);
    if (!parsed.href.startsWith(base)) return undefined;
  } catch {
    return undefined;
  }

  return routeFromUrl(parsed, source);
}

function routeFromUrl(parsed: URL, source: FileUrlMode): ParsedFileUrl | undefined {
  if (!parsed.pathname.endsWith('/') && !parsed.pathname.endsWith('/index.php')) {
    if (source === 'strict' && parsed.search) {
      const params = fileQueryParams(parsed, source);
      if (['module', 'method', 'm', 'f', 'fileID'].some(key => params.has(key))) return undefined;
    }
    const read = /\/file-read-(\d+)(?:\.([A-Za-z0-9]+))?$/.exec(parsed.pathname);
    if (read && (read[2] || source === 'strict')) return fileRoute(read[1], 'read', read[2]?.toLowerCase());
    if (source === 'imageSrc') return undefined;
    const download = /\/file-download-(\d+)(?:-left)?\.html$/.exec(parsed.pathname);
    return download ? fileRoute(download[1], 'download') : undefined;
  }

  const params = fileQueryParams(parsed, source);
  if (source === 'strict' && (params.getAll('fileID').length !== 1
    || params.getAll('module').length + params.getAll('m').length !== 1
    || params.getAll('method').length + params.getAll('f').length !== 1)) return undefined;

  for (const [moduleKey, methodKey] of [['module', 'method'], ['m', 'f']]) {
    const method = params.get(methodKey);
    if (params.get(moduleKey) === 'file' && (method === 'read' || (source !== 'imageSrc' && method === 'download'))) {
      const digits = params.get('fileID');
      if (digits && /^\d+$/.test(digits)) return fileRoute(digits, method);
    }
  }
}

function fileRoute(digits: string, method: ParsedFileUrl['method'], extension?: string): ParsedFileUrl | undefined {
  const fileID = fileNumber(digits);
  if (fileID) return extension ? { fileID, method, extension } : { fileID, method };
}

/** 普通附件按数字 ID 定位，协同文档图片由文档 ID 和 GID 共同定位。 */
export type ParsedFileReference =
  | { type: 'file'; fileID: number; method?: 'read' | 'download'; extension?: string }
  | { type: 'documentImage'; docID: number; gid: string };

/** @internal Accept decimal IDs from ZenTao JSON without coercing other strings or booleans. */
export function fileNumber(value: unknown): number | undefined {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
}

/** @internal Document image source IDs are ASCII, sometimes with Base64 padding. */
export function isDocumentGid(value: unknown): value is string {
  return typeof value === 'string' && /^[\w+/-]+={0,2}$/.test(value);
}

/** @internal Snapshot display can recover older links that are too ambiguous for a download. */
export function documentImageRoute(url: URL, mode: 'snapshot' | 'reference') {
  const strict = mode === 'reference';
  const query = fileQueryParams(url, strict ? 'strict' : 'imageSrc');
  const path = /\/file-ajaxQuery-([^-]+)-doc-(\d+)-[^-]*-editor\.html$/i.exec(url.pathname);
  const keys = ['m', 'f', 'module', 'method', 'fileID', 'objectType', 'objectID', 'title', 'extra'];
  try {
    let encoded: string;
    let docID: number | undefined;
    if (path) {
      if (strict && keys.some(key => query.has(key))) return;
      encoded = decodeURIComponent(path[1]);
      docID = fileNumber(path[2]);
    } else {
      if (!url.pathname.endsWith('/') && !url.pathname.endsWith('/index.php')) return;
      if (strict && (keys.some(key => query.getAll(key).length > 1)
        || ((query.has('m') || query.has('f')) && (query.has('module') || query.has('method'))))) return;
      if ((query.get('m') ?? query.get('module')) !== 'file'
        || (query.get('f') ?? query.get('method'))?.toLowerCase() !== 'ajaxquery'
        || query.get('objectType') !== 'doc' || query.get('extra') !== 'editor') return;
      encoded = query.get('fileID') ?? '';
      docID = fileNumber(query.get('objectID'));
    }
    const key = atob(encoded);
    if (!key.startsWith('g-')) return;
    const gid = key.slice(2);
    if (strict) {
      const canonical = btoa(key);
      if (!docID || !isDocumentGid(gid) || (encoded !== canonical && encoded !== canonical.replace(/=+$/, ''))) return;
    }
    return { docID, gid };
  } catch {
    return;
  }
}

/** @internal Enforce the installation boundary for root-relative URLs as well as absolute URLs. */
export function fileReferenceRoute(source: string | number, siteUrl?: string): ParsedFileReference | undefined {
  const input = typeof source === 'string' ? source.trim() : source;
  const id = fileNumber(typeof input === 'string' ? input.replace(/^file:[ \t]*/i, '') : input);
  if (id) return { type: 'file', fileID: id };
  if (typeof input !== 'string' || !input || /[\\\p{Cc}]/u.test(input)) return;
  const absolute = /^(?:https?:)?\/\//i.test(input);
  if (absolute && !siteUrl) return;
  if (!absolute && /^[a-z][\w+.-]*:/i.test(input)) return;
  try {
    const site = siteUrl === undefined ? 'https://zentao.invalid' : tryNormalizeSiteUrl(siteUrl);
    if (!site) return;
    const root = site + '/';
    const url = new URL(input, root);
    if (!url.href.startsWith(root) || url.username || url.password) return;
    const file = routeFromUrl(url, 'strict');
    if (file) return { type: 'file', ...file };
    const image = documentImageRoute(url, 'reference');
    if (image?.docID) return { type: 'documentImage', docID: image.docID, gid: image.gid };
  } catch {
    return;
  }
}
