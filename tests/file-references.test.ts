import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
  parseFileReference, parseFileUrl, resolveFileReference, setGlobalOptions, ZentaoClient,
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
  setGlobalOptions({ version: undefined, client: undefined, actionAssistant: undefined });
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
