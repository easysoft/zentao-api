import { afterEach, beforeEach, expect, expectTypeOf, test } from 'bun:test';
import {
  createFileLink, parseFileReference, parseFileUrl, readFile, resolveFileReference, setGlobalOptions, ZentaoClient,
  type FileReferenceSource,
} from '../src/index';

const servers: ReturnType<typeof Bun.serve>[] = [];
const paths: string[] = [];
function serve(handle: (path: string, url: URL, req: Request) => Response | Promise<Response>): ZentaoClient {
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      const path = url.pathname.replace('/pm/api.php/v2', '');
      paths.push(path);
      return handle(path, url, req);
    },
  });
  servers.push(server);
  return new ZentaoClient({ baseUrl: server.url.href + 'pm', token: 'file-token' });
}

beforeEach(() => {
  setGlobalOptions({ version: '23.0' });
});
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  paths.length = 0;
  setGlobalOptions({ version: undefined, client: undefined, actionAssistant: undefined, relative: undefined });
});

const image = '/pm/file-ajaxQuery-Zy1hYmM=-doc-7-YWJj-editor.html#misleading';
const html = `<img src="https://elsewhere.test${image}" alt="foreign">
<img src="${image.replace('-7-', '-8-')}" alt="wrong doc">
<img src="${image.replace('Zy1hYmM=', 'Zy14')}" alt="wrong gid">
<img src="${image}" alt="设计 &amp; 测试.png">`;
const file = { id: '42', title: '设计 & 测试.png', extension: '.PNG', size: '122', objectType: 'doc', objectID: '7', gid: 'abc' };
const copy = { ...file, id: 99, objectID: 8 };

test('resolveFileReference accepts legacy routes, numbers and current-site URLs and only exposes file metadata', async () => {
  const client = serve((_path, _url, req) => {
    expect(req.headers.get('Token')).toBe('file-token');
    return Response.json({ file: { ...file, title: 'folder\\报告', extension: 'PDF', size: '0', realPath: '/private/report' } });
  });
  setGlobalOptions({ version: '22.5', client });
  for (const source of [
    42, '0042', 'file:42', client.siteUrl + '/file-read-42.png', 'file-download-42.html',
    parseFileUrl('/file-read-42.txt')!, parseFileReference('42')!,
  ]) {
    expect(await resolveFileReference(source)).toEqual({
      fileID: 42, title: 'folder\\报告', filename: '报告.pdf', extension: 'pdf', contentType: 'application/pdf',
      size: 0, objectType: 'doc', objectID: 7, gid: 'abc',
    });
  }
  expect(paths).toEqual(Array(7).fill('/files/42'));
});

test('metadata handles missing extensions, empty names, invalid sizes and unknown files', async () => {
  const entries = [
    { id: 42, title: '../Name.TIF', size: -10, objectID: '0' },
    { id: '42', title: '..', extension: 'unknown', size: '1e03' },
    { id: 42, extension: '../jpg' },
  ];
  const client = serve(() => Response.json({ file: entries.shift() }));
  expect(await resolveFileReference(42, { client })).toEqual({
    fileID: 42, title: '../Name.TIF', filename: 'Name.TIF', contentType: 'image/tiff', extension: 'tif', objectID: 0,
  });
  expect(await resolveFileReference(42, { client })).toEqual({
    fileID: 42, title: '..', filename: '42.unknown', contentType: 'application/octet-stream', extension: 'unknown',
  });
  expect(await resolveFileReference(42, { client })).toEqual({
    fileID: 42, filename: '42', contentType: 'application/octet-stream',
  });
});

test('an exact document and GID match needs one unpadded file/get and no document request', async () => {
  const client = serve((_path, url) => {
    expect(Object.fromEntries(url.searchParams)).toEqual({ objectType: 'doc', objectID: '7' });
    return Response.json({ status: 'success', file });
  });
  const ref = parseFileReference(image, client.siteUrl)!;
  expect(await resolveFileReference(ref, { client, document: { id: 7 } })).toEqual({
    fileID: 42, title: file.title, filename: file.title, contentType: 'image/png', extension: 'png',
    objectType: 'doc', objectID: 7, gid: 'abc', size: 122,
  });
  expect(paths).toEqual(['/files/Zy1hYmM']);
});

test('copied images use only a matching HTML alt and check ownership again, reusing a supplied document', async () => {
  const client = serve((path, url, req) => {
    expect(req.method).toBe('GET');
    if (url.searchParams.get('mode') === 'getconfig') return Response.json({ version: '23.0' });
    expect(req.headers.get('ZenTao-Action-Assistant')).toBe('Reader');
    if (path === '/files/Zy1hYmM') return Response.json({ file: copy });
    if (path === '/doc/docs/7') return Response.json({ doc: { id: 7, contentType: 'doc', content: 'unneeded', html } });
    expect(Object.fromEntries(url.searchParams)).toEqual({
      objectType: 'doc', objectID: '7', extra: 'editor', title: btoa(encodeURIComponent(file.title)),
    });
    return Response.json({ data: { ...file, realPath: 'private' } });
  });
  setGlobalOptions({ actionAssistant: 'Other' });
  const options = { client, forceRefreshConfig: true, actionAssistant: 'Reader' };
  const result = await resolveFileReference(image, options);
  expect(result.fileID).toBe(42);
  expect(result).not.toHaveProperty('realPath');
  expect(paths.splice(0)).toEqual(['/pm/', '/files/Zy1hYmM', '/doc/docs/7', '/files/0']);
  expect(await resolveFileReference(image, { ...options, document: { id: '7', html } })).toEqual(result);
  expect(paths).toEqual(['/pm/', '/files/Zy1hYmM', '/files/0']);
});

test('invalid sources and inconsistent document IDs are rejected before config or metadata requests', async () => {
  const client = serve(() => new Response(null, { status: 500 }));
  setGlobalOptions({ version: undefined });
  await expect(resolveFileReference(42)).rejects.toMatchObject({ code: 'E_NO_GLOBAL_CLIENT' });
  for (const source of [
    0, -1, NaN, 'https://other.test/pm/file-read-42.txt', '/other/file-read-42.txt', null,
    { type: 'documentImage', docID: 0, gid: 'abc' }, { type: 'documentImage', docID: 7, gid: 'x?' },
    { type: 'file', fileID: -1 }, { fileID: 2, method: 'edit' }, { type: 'other', fileID: 2 },
  ]) {
    await expect(resolveFileReference(source as FileReferenceSource, { client })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
  }
  await expect(resolveFileReference(image, { client, document: { id: 8, html } }))
    .rejects.toMatchObject({ code: 'E_FILE_REFERENCE_MISMATCH' });
  expect(paths).toEqual([]);
});

test('an ambiguous GID never resolves to an attachment from another object, even with a matching title', async () => {
  let scoped: unknown;
  const client = serve(path => {
    if (path === '/doc/docs/7') return Response.json({ doc: { id: 8, html } });
    if (path === '/files/0') return Response.json({ data: scoped });
    return Response.json({ file: copy });
  });
  const mismatch = { code: 'E_FILE_REFERENCE_MISMATCH' };
  await expect(resolveFileReference(42, { client })).rejects.toMatchObject(mismatch);
  await expect(resolveFileReference(image, { client })).rejects.toMatchObject(mismatch);
  await expect(resolveFileReference(image, { client, document: { html: '<img src="' + image + '">' } })).rejects.toMatchObject(mismatch);
  expect(paths.splice(0)).toEqual(['/files/42', '/files/Zy1hYmM', '/doc/docs/7', '/files/Zy1hYmM']);
  for (const entry of [copy, { ...file, id: '1e03' }, { ...file, gid: 'xxx' }, { ...file, objectType: 'bug' }, undefined]) {
    scoped = entry;
    await expect(resolveFileReference(image, { client, document: { html } })).rejects.toMatchObject(mismatch);
    expect(paths.splice(0)).toEqual(['/files/Zy1hYmM', '/files/0']);
  }
});

test('lookup errors and denied access are not retried with a scoped lookup', async () => {
  const client = serve(() => paths.length === 1
    ? new Response('denied', { status: 403 }) : Response.json({ status: 'fail', message: 'denied' }));
  await expect(resolveFileReference(image, { client })).rejects.toMatchObject({ code: 'E_HTTP_ERROR' });
  await expect(resolveFileReference(image, { client })).rejects.toMatchObject({ code: 'E_API_FAILED' });
  expect(paths).toEqual(['/files/Zy1hYmM', '/files/Zy1hYmM']);
});

test('cancel a config probe or in-flight file/get without continuing the lookup', async () => {
  const controller = new AbortController();
  const client = serve(() => {
    controller.abort();
    return Response.json({ file: copy });
  });
  const signal = controller.signal;
  await expect(resolveFileReference(image, { client, signal })).rejects.toMatchObject({ code: 'E_ABORTED' });
  await expect(resolveFileReference(image, { client, signal, forceRefreshConfig: true, skipVersionCheckOnConfigError: true }))
    .rejects.toMatchObject({ code: 'E_ABORTED' });
  expect(paths).toEqual(['/files/Zy1hYmM']);
});

test('readFile preserves binary bytes, names, inferred MIME and plain Base64 across source forms', async () => {
  const bytes = Uint8Array.of(0, 255, 195, 40);
  const streams: string[] = [];
  const client = serve((path, url, req) => {
    expect(req.headers.get('ZenTao-Action-Assistant')).toBe('Files');
    expect(req.headers.get('Token')).toBe('file-token');
    if (path === '/files/42') return Response.json({ file: { id: 42, title: '报告', extension: 'pdf' } });
    streams.push(url.search);
    if (url.searchParams.get('stream') === '1') return new Response('AP/DKA==');
    return new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  setGlobalOptions({ client, actionAssistant: 'Files' });
  const binary = await readFile('file:42');
  expectTypeOf(binary.data).toEqualTypeOf<ArrayBuffer>();
  expect(binary).toEqual({ fileID: 42, filename: '报告.pdf', title: '报告', extension: 'pdf', contentType: 'application/pdf', data: bytes.buffer });
  const blob = await readFile('file-download-42.html', { responseType: 'blob' });
  expectTypeOf(blob.data).toEqualTypeOf<Blob>();
  expect(blob.data.type).toBe('application/pdf');
  expect(await blob.data.arrayBuffer()).toEqual(bytes.buffer);
  const base64 = await readFile(parseFileReference('file-read-42.png')!, { responseType: 'base64' });
  expectTypeOf(base64.data).toEqualTypeOf<string>();
  expect(base64.data).toBe('AP/DKA==');
  expect(streams).toEqual(['?stream=0', '?stream=0', '?stream=1']);
  expect(paths).toEqual(Array(3).fill(['/files/42', '/files/42/read']).flat());
});

test('readFile reuses one forced version check and only reads the verified copy', async () => {
  const client = serve((path, url) => {
    if (url.searchParams.get('mode') === 'getconfig') return Response.json({ version: 'biz14.0' });
    if (path === '/files/Zy1hYmM') return Response.json({ file: copy });
    if (path === '/files/0') return Response.json({ result: 'success', data: file });
    return new Response(Uint8Array.of(1));
  });
  const result = await readFile(image, { client, document: { html }, forceRefreshConfig: true, responseType: 'arrayBuffer' });
  expectTypeOf(result.data).toEqualTypeOf<ArrayBuffer>();
  expect(result.fileID).toBe(42);
  expect(result.data.byteLength).toBe(1);
  expect(paths).toEqual(['/pm/', '/files/Zy1hYmM', '/files/0', '/files/42/read']);
});

test('readFile uses the detected legacy version throughout metadata lookup and download', async () => {
  const bytes = Uint8Array.of(0, 128, 255, 1);
  const client = serve((path, url, req) => {
    if (url.searchParams.get('mode') === 'getconfig') return Response.json({ version: '22.6' });
    expect(req.headers.get('Token')).toBe('file-token');
    if (path === '/files/42') return Response.json({ file });
    expect(url.search).toBe('');
    return new Response(bytes, { headers: { 'Content-Disposition': 'attachment', 'Content-Type': 'application/octet-stream' } });
  });
  const options = { client, forceRefreshConfig: true };
  const result = await readFile('file-read-42.png', options);
  expect(result.filename).toBe(file.title);
  expect(result.data).toEqual(bytes.buffer);
  const blob = await readFile(42, { ...options, responseType: 'blob' });
  expect(blob.data.type).toBe('image/png');
  expect(await blob.data.arrayBuffer()).toEqual(bytes.buffer);
  expect((await readFile(42, { ...options, responseType: 'base64' })).data).toBe('AID/AQ==');
  expect(paths).toEqual(Array(3).fill(['/pm/', '/files/42', '/files/42/download']).flat());
});

test('readFile rejects a non-file response before exposing a legacy download stream', async () => {
  setGlobalOptions({ version: '22.5' });
  const client = serve(path => path === '/files/42' ? Response.json({ file }) : Response.json({ status: 'success' }));
  await expect(readFile(42, { client, responseType: 'response' })).rejects.toMatchObject({ code: 'E_API_FAILED' });
  expect(paths).toEqual(['/files/42', '/files/42/download']);
});

test('readFile keeps zero-byte files and unknown formats', async () => {
  const client = serve(path => path === '/files/42' ? Response.json({ file: { id: 42, size: 0 } }) : new Response(null));
  expect((await readFile(42, { client })).data.byteLength).toBe(0);
  expect((await readFile(42, { client, responseType: 'blob' })).data.size).toBe(0);
  expect((await readFile(42, { client, responseType: 'base64' })).data).toBe('');
});

test('readFile checks the selected format and file/read version before looking up any data', async () => {
  const client = serve(() => Response.json({ file }));
  setGlobalOptions({ version: '22.4' });
  await expect(readFile(42, { client, responseType: 'json' as never })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
  await expect(readFile(image, { client, skipVersionCheckOnConfigError: true })).rejects.toMatchObject({
    code: 'E_UNSUPPORTED_ZENTAO_VERSION', params: { action: 'file/read' },
  });
  await expect(readFile('https://foreign.test/pm/file-read-42.txt', { client })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
  expect(paths).toEqual([]);
});

test('readFile stops on ownership mismatch and propagates file/read HTTP failures', async () => {
  const client = serve(path => path.endsWith('/read') ? new Response('denied', { status: 403 }) : Response.json({ file }));
  await expect(readFile(43, { client })).rejects.toMatchObject({ code: 'E_FILE_REFERENCE_MISMATCH' });
  await expect(readFile(42, { client })).rejects.toMatchObject({ code: 'E_HTTP_ERROR', details: { status: 403 } });
  expect(paths).toEqual(['/files/43', '/files/42', '/files/42/read']);
});

test.each(['22.7', '23.0'])('readFile forwards cancellation while fetching bytes on %s', async version => {
  setGlobalOptions({ version });
  const controller = new AbortController();
  const client = serve(path => {
    if (path === '/files/42') return Response.json({ file });
    controller.abort();
    return new Response('ignored');
  });
  await expect(readFile(42, { client, signal: controller.signal })).rejects.toMatchObject({ code: 'E_ABORTED' });
  expect(paths).toEqual(['/files/42', version === '22.7' ? '/files/42/download' : '/files/42/read']);
});

test('legacy buffered downloads distinguish a stalled body from external cancellation', async () => {
  setGlobalOptions({ version: '22.7' });
  const controller = new AbortController();
  const client = serve(path => {
    if (path === '/files/42') return Response.json({ file });
    return new Response(new ReadableStream({
      start(stream) {
        stream.enqueue(Uint8Array.of(1));
        if (paths.length === 4) setTimeout(() => controller.abort(), 30);
      },
    }), { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  await expect(readFile(42, { client, timeout: 200 })).rejects.toMatchObject({ code: 'E_TIMEOUT' });
  await expect(readFile(42, { client, signal: controller.signal, timeout: 2_000 })).rejects.toMatchObject({ code: 'E_ABORTED' });
  expect(paths).toEqual(['/files/42', '/files/42/download', '/files/42', '/files/42/download']);
});

test.each(['22.7', '23.0'])('readFile returns a live, unconsumed Response with status, headers and binary chunks on %s', async version => {
  setGlobalOptions({ version });
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const client = serve((path, url) => {
    if (path === '/files/42') return Response.json({ file });
    expect(url.search).toBe(version === '22.7' ? '' : '?stream=0');
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller;
        controller.enqueue(Uint8Array.of(0, 255));
      },
    }), { status: 206, headers: { 'X-File': 'original', 'Content-Disposition': 'attachment; filename="test.png"' } });
  });
  const result = await readFile('file-download-42.html', { client, responseType: 'response', timeout: 2_000 });
  expectTypeOf(result.data).toEqualTypeOf<Response>();
  expect(result.filename).toBe(file.title);
  expect(result.data.bodyUsed).toBe(false);
  expect(result.data.headers.get('X-File')).toBe('original');
  expect(result.data.status).toBe(206);
  const reader = result.data.body!.getReader();
  expect((await reader.read()).value).toEqual(Uint8Array.of(0, 255));
  stream.enqueue(Uint8Array.of(128));
  stream.close();
  expect((await reader.read()).value).toEqual(Uint8Array.of(128));
  expect((await reader.read()).done).toBe(true);
  expect(paths).toEqual(['/files/42', version === '22.7' ? '/files/42/download' : '/files/42/read']);
});

test('signal and timeout continue to govern a download after headers arrive', async () => {
  const client = serve(path => path === '/files/42' ? Response.json({ file }) : new Response(new ReadableStream({
    start(controller) { controller.enqueue(Uint8Array.of(1)); },
  })));
  const controller = new AbortController();
  const download = await readFile(42, { client, signal: controller.signal, responseType: 'response', timeout: 2_000 });
  const consuming = download.data.arrayBuffer();
  controller.abort();
  await expect(consuming).rejects.toBeDefined();
  const slow = await readFile(42, { client, responseType: 'response', timeout: 250 });
  await expect(slow.data.arrayBuffer()).rejects.toBeDefined();
  expect(paths).toEqual(['/files/42', '/files/42/read', '/files/42', '/files/42/read']);
});

test.each([
  ['GET', 'index.php?m=file&f=read&fileID=42&t=png', 'index.php?m=file&f=download&fileID=42'],
  ['PATH_INFO', 'file-read-42.png', 'file-download-42.html'],
  ['PATH_INFO2', 'index.php/file-read-42.png', 'index.php/file-download-42.html'],
] as const)('createFileLink uses %s routing, checks metadata and omits session and input parameters', async (requestType, read, download) => {
  const client = serve((path, url, req) => {
    if (url.searchParams.get('mode') === 'getconfig') {
      expect(req.headers.has('Token')).toBe(false);
      return Response.json({ version: '22.5', requestType, requestFix: '-', moduleVar: 'm', methodVar: 'f', viewVar: 't', sessionVar: 'sid' });
    }
    expect(path).toBe('/files/42');
    expect(req.headers.get('ZenTao-Action-Assistant')).toBe('Writer');
    return Response.json({ file });
  });
  setGlobalOptions({ client, relative: true, actionAssistant: 'Writer' });
  const readPath = await createFileLink(client.siteUrl + '/file-read-42.gif?sid=private#untrusted');
  expect(readPath).toBe('/pm/' + read);
  expect(parseFileReference(readPath, client.siteUrl)).toMatchObject({ type: 'file', method: 'read', fileID: 42 });
  const downloadUrl = await createFileLink('file:42', { method: 'download', relative: false });
  expect(downloadUrl).toBe(client.siteUrl + '/' + download);
  expect(parseFileReference(downloadUrl, client.siteUrl)).toEqual({ type: 'file', method: 'download', fileID: 42 });
  expect(await createFileLink(42, { method: 'read' })).toBe(readPath);
  expect(await createFileLink('file-download-42.html')).toBe('/pm/' + download);
  expect(paths).toEqual(['/pm/', '/files/42', '/files/42', '/files/42', '/files/42']);
});

test('createFileLink honors a site router, instance prefix and custom variable or separator names', async () => {
  const client = serve((_path, url) => {
    if (!url.searchParams.has('mode')) return Response.json({ file });
    const routing = { version: '23.0', webRoot: '/pm/', instCode: 'team', router: 'app.php' };
    if (paths.length === 1) return Response.json({ ...routing, requestType: 'PATH_INFO2', requestFix: '_' });
    return Response.json({ ...routing, requestType: 'GET', moduleVar: 'mod', methodVar: 'act', viewVar: 'view' });
  });
  expect(await createFileLink(42, { client })).toBe(client.siteUrl + '/team/app.php/file_read_42.png');
  expect(await createFileLink(42, { client, forceRefreshConfig: true, relative: true }))
    .toBe('/pm/team/app.php?mod=file&act=read&fileID=42&view=png');
  expect(paths).toEqual(['/pm/', '/files/42', '/pm/', '/files/42']);
});

test('createFileLink validates document copies and uses the resolved numeric ID', async () => {
  const client = serve((path, url) => {
    if (url.searchParams.has('mode')) return Response.json({ version: '22.5', requestType: 'PATH_INFO', requestFix: '-' });
    if (path === '/files/Zy1hYmM') return Response.json({ file: copy });
    return Response.json({ data: file });
  });
  const result = await createFileLink(image, { client, document: { id: 7, html }, forceRefreshConfig: true });
  expect(result).toBe(client.siteUrl + '/file-read-42.png');
  expect(paths).toEqual(['/pm/', '/files/Zy1hYmM', '/files/0']);
});

test('createFileLink rejects invalid links and unsafe read extensions but supports downloads without a suffix', async () => {
  const client = serve((_path, url) => {
    if (url.searchParams.has('mode')) return Response.json({ version: '23.0', requestType: 'PATH_INFO', requestFix: '-' });
    return Response.json({ file: { id: 42, extension: 'png?sid=private' } });
  });
  await expect(createFileLink(42, { client, method: 'edit' as never })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
  await expect(createFileLink('/other/file-read-42.png', { client })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
  await expect(createFileLink(42, { client, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'E_ABORTED' });
  expect(paths).toEqual([]);
  await expect(createFileLink(43, { client })).rejects.toMatchObject({ code: 'E_FILE_REFERENCE_MISMATCH' });
  await expect(createFileLink(42, { client })).rejects.toMatchObject({ code: 'E_API_FAILED' });
  expect(await createFileLink(42, { client, method: 'download' })).toBe(client.siteUrl + '/file-download-42.html');
});
