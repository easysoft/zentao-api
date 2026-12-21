import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ZentaoClient,
  defineModules,
  exportRegistry,
  getModuleAction,
  getModuleActionParams,
  request,
  setGlobalOptions,
  type FileCreateResult,
} from '../src/index';
import { resetModuleDefinitions } from '../src/modules/registry';

function createMockServer(handler: (req: Request) => Response | Promise<Response>) {
  return Bun.serve({ port: 0, fetch: req => new URL(req.url).searchParams.get('mode') === 'getconfig'
    ? Response.json({ version: '22.5' }) : handler(req) });
}

afterEach(() => {
  resetModuleDefinitions();
  setGlobalOptions({ version: undefined });
});

describe('high-level file uploads', () => {
  test('generates multipart metadata for file/create', () => {
    const action = getModuleAction('file', 'create');
    const properties = action?.requestBody?.schema.properties as Record<string, Record<string, unknown>>;

    expect(action?.requestBody?.mediaType).toBe('multipart/form-data');
    expect(properties.file.format).toBe('binary');
  });

  test('keeps file association fields optional after a registry reset', () => {
    resetModuleDefinitions();
    const params = getModuleActionParams('file', 'create', { roles: ['body'] });
    for (const name of ['objectType', 'objectID', 'extra']) {
      expect(params).toContainEqual(expect.objectContaining({ name, required: false }));
    }
    expect(params.filter(param => param.required).map(param => param.name)).toEqual(['file']);
    expect(getModuleActionParams('file', 'update', { roles: ['body'] })
      .filter(param => param.required).map(param => param.name)).toEqual(['fileName']);
    expect(getModuleActionParams('file', 'update', { roles: ['body'] }).map(param => param.name)).toEqual(['fileName']);
    expect(getModuleActionParams('file', 'update', { roles: ['body'] }).some(param => param.name === 'extra')).toBe(false);
    expect(exportRegistry().file.actions.find(action => action.name === 'create')?.bodyParams)
      .toContainEqual(expect.objectContaining({ name: 'extra', type: 'string', required: false, defaultValue: 'editor' }));
  });

  test('removes file/link from built-in lookup, reset, export and dispatch', async () => {
    for (const reset of [false, true]) {
      if (reset) resetModuleDefinitions();
      expect(getModuleAction('file', 'link')).toBeUndefined();
      expect(exportRegistry().file.actions.some(action => action.name === 'link')).toBe(false);
      expect(getModuleActionParams('file', 'create', { roles: ['query'] }))
        .toContainEqual(expect.objectContaining({ name: 'uid', type: 'string', required: false }));
    }
    const client = new ZentaoClient('https://zentao.test');
    await expect(request('file/link', {}, { client })).rejects.toMatchObject({ code: 'E_INVALID_ACTION' });
  });

  test('uploads with a uid in the query at each supported edition boundary', async () => {
    const requests: string[] = [];
    const server = createMockServer(async req => {
      const url = new URL(req.url);
      requests.push(url.pathname);
      expect(req.method).toBe('POST');
      expect(url.pathname).toBe('/api.php/v2/files');
      expect(url.searchParams.get('uid')).toBe('manual-batch');
      expect(url.searchParams.get('extra')).toBe('');
      const form = await req.formData();
      expect([...form.keys()]).toEqual(['file']);
      return Response.json({ status: 'success', data: { id: 45, url: '/file-read-45.png' } });
    });
    try {
      const client = new ZentaoClient(server.url.href);
      const params = { file: new Blob(['image']), uid: 'flat', data: { uid: 'manual-batch', extra: '' } };
      for (const version of ['22.9', 'biz13.9', 'max8.9', 'ipd5.9']) {
        setGlobalOptions({ version });
        await expect(request('file/create', params, { client })).rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
      }
      expect(requests).toEqual([]);
      for (const version of ['23.0', 'biz14.0', 'max9.0', 'ipd6.0']) {
        setGlobalOptions({ version });
        await expect(request('file/create', params, { client })).resolves.toMatchObject({ status: 'success', data: { id: 45 } });
      }
      expect(requests).toHaveLength(4);
    } finally { server.stop(true); }
  });

  test('keeps ordinary attachments out of the session batch used by later document saves', async () => {
    const owners = new Map<number, string>();
    const batches = new Map<string, number[]>();
    const server = createMockServer(async req => {
      const url = new URL(req.url);
      expect(req.headers.get('Token')).toBe('ss_same_session');
      if (req.method === 'POST') {
        const form = await req.formData();
        const uid = url.searchParams.get('uid') ?? 'apiv2';
        const id = owners.size + 1;
        owners.set(id, form.get('objectType') + '/' + form.get('objectID'));
        batches.set(uid, [...(batches.get(uid) ?? []), id]);
        expect(url.searchParams.get('extra') ?? form.get('extra')).toBe('');
        expect(form.has('uid')).toBe(false);
        return Response.json({ status: 'success', id });
      }
      expect(url.pathname).toBe('/api.php/v2/doc/docs/20447');
      const { uid = 'apiv2' } = await req.json() as { uid?: string };
      // ZenTao binds every file in the selected session batch, even without a body reference.
      for (const id of batches.get(uid) ?? []) owners.set(id, 'doc/20447');
      return Response.json({ status: 'success' });
    });
    try {
      setGlobalOptions({ version: 'ipd6.1' });
      const client = new ZentaoClient({ baseUrl: server.url.href, token: 'ss_same_session' });
      const params = Object.freeze({ file: new Blob(['note']), objectType: 'bug', objectID: 207, extra: '' });
      await Promise.all([request('file/create', params, { client }), request('file/create', params, { client, raw: true })]);
      await request('file/create', { ...params, data: JSON.stringify({ objectType: 'doc', objectID: 20447 }) }, { client });
      await request('doc/update', { docID: 20447, title: 'Notes', contentType: 'doc', content: 'New text' }, { client });
      expect([...owners.values()]).toEqual(['bug/207', 'bug/207', 'doc/20447']);
      expect(batches.size).toBe(3);
      expect(batches.has('apiv2')).toBe(false);
      for (const uid of batches.keys()) expect(uid).toMatch(/^[A-Za-z0-9_-]+$/);
    } finally { server.stop(true); }
  });

  test('isolates ordinary uploads only when binding is supported and preserves explicit uid precedence', async () => {
    const urls: URL[] = [];
    const server = createMockServer(req => {
      urls.push(new URL(req.url));
      return Response.json({ status: 'success', id: 42 });
    });
    try {
      const client = new ZentaoClient(server.url.href);
      const params = { file: new Blob(['note']), objectType: 'story', objectID: 7, data: { extra: '' } };
      for (const version of ['22.9', 'biz13.9', 'max8.9', 'ipd5.9']) {
        setGlobalOptions({ version });
        await request('file/create', params, { client });
        expect(urls.at(-1)?.search).toBe('');
      }
      for (const version of ['23.0', 'biz14.0', 'max9.0', 'ipd6.0']) {
        setGlobalOptions({ version });
        await request('file/create', params, { client });
        const query = urls.at(-1)!.searchParams;
        expect(query.get('uid')).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(query.get('extra')).toBe('');
      }
      await request('file/create', { ...params, uid: 'flat', data: { uid: 'manual', extra: '' } }, { client });
      expect(urls.at(-1)?.searchParams.get('uid')).toBe('manual');
      expect(urls).toHaveLength(9);
    } finally { server.stop(true); }
  });

  test('keeps multipart uploads unchanged when the version check was skipped', async () => {
    const urls: URL[] = [];
    const server = Bun.serve({ port: 0, async fetch(req) {
      const url = new URL(req.url);
      urls.push(url);
      if (url.searchParams.has('mode')) return new Response(null, { status: 503 });
      expect((await req.formData()).get('extra')).toBe('');
      return Response.json({ id: 42 });
    } });
    try {
      setGlobalOptions({ version: '23.0' });
      const client = new ZentaoClient(server.url.href);
      await request('file/create', { file: new Blob(['note']), objectType: 'bug', objectID: 207, extra: '' }, {
        client, forceRefreshConfig: true, skipVersionCheckOnConfigError: true,
      });
      expect(urls.map(url => url.pathname + url.search)).toEqual(['/?mode=getconfig', '/api.php/v2/files']);
    } finally { server.stop(true); }
  });

  test('defaults multipart extra to editor and honors explicit values and data precedence', async () => {
    const forms: FormData[] = [];
    const server = createMockServer(async req => {
      expect(req.method).toBe('POST');
      expect(new URL(req.url).pathname).toBe('/api.php/v2/files');
      expect(new URL(req.url).search).toBe('');
      forms.push(await req.formData());
      return Response.json({ status: 'success', id: 46, url: '/file-read-46.png', data: { id: 46, url: '/file-read-46.png' } });
    });
    try {
      const client = new ZentaoClient(server.url.href);
      const file = new Blob(['image']);
      for (const [version, params, expected] of [
        ['22.0', { file }, 'editor'],
        ['biz13.0', { file }, 'editor'],
        ['max8.0', { file }, 'editor'],
        ['ipd5.0', { file }, 'editor'],
        ['23.0', { file }, 'editor'],
        ['23.0', { data: { file } }, 'editor'],
        ['23.0', { file, data: '{}' }, 'editor'],
        ['23.0', { file, extra: '' }, ''],
        ['23.0', { file, extra: 'editor' }, 'editor'],
        ['23.0', { file, extra: 'unknown' }, 'unknown'],
        ['23.0', { file, extra: 'editor', data: { extra: '' } }, ''],
        ['23.0', { file, extra: '', data: JSON.stringify({ extra: 'editor' }) }, 'editor'],
        ['23.0', { data: { file, extra: 'editor' } }, 'editor'],
      ] as const) {
        setGlobalOptions({ version });
        const uploaded = await request('file/create', params, { client });
        expect(uploaded.data).toEqual({ id: 46, url: '/file-read-46.png' });
        expect(forms.at(-1)?.get('extra')).toBe(expected);
        expect(forms.at(-1)?.get('objectType')).toBeNull();
        expect(forms.at(-1)?.get('objectID')).toBeNull();
        expect(await (forms.at(-1)?.get('file') as File).text()).toBe('image');
      }
      expect(forms).toHaveLength(13);
    } finally { server.stop(true); }
  });

  test.each([
    { label: 'omitted association', params: {}, objectType: null, objectID: null },
    { label: 'explicit empty association', params: { objectType: '', objectID: 0 }, objectType: '', objectID: '0' },
  ])('uploads with $label and renames without association fields', async ({ params, objectType, objectID }) => {
    let receivedForm: FormData | undefined;
    let receivedUpdate: unknown;
    const server = createMockServer(async (req) => {
      if (req.method === 'POST') receivedForm = await req.formData();
      if (req.method === 'PUT') receivedUpdate = await req.json();
      return Response.json({ status: 'success', data: { id: 45 } });
    });

    try {
      const client = new ZentaoClient(server.url.toString());
      const uploaded = await request('file/create', { file: new Blob(['unattached']), ...params }, { client });
      expect(uploaded.data?.id).toBe(45);
      expect(receivedForm?.get('objectType')).toBe(objectType);
      expect(receivedForm?.get('objectID')).toBe(objectID);
      expect(await (receivedForm?.get('file') as File).text()).toBe('unattached');

      const updated = await request('file/update', { id: 45, fileName: 'renamed.txt' }, { client });
      expect(updated.status).toBe('success');
      expect(receivedUpdate).toEqual({ fileName: 'renamed.txt' });
    } finally {
      server.stop();
    }
  });

  test('uploads a local path as multipart and normalizes the response', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zentao-api-upload-'));
    const path = join(dir, 'upload-note.txt');
    const content = 'zentao-api multipart upload';
    writeFileSync(path, content);

    let receivedContentType = '';
    let receivedToken = '';
    let receivedAssistant: string | null = null;
    let receivedObjectType: FormDataEntryValue | null = null;
    let receivedObjectID: FormDataEntryValue | null = null;
    let receivedFilename = '';
    let receivedFileType = '';
    let receivedContent = '';
    const server = createMockServer(async (req) => {
      receivedContentType = req.headers.get('Content-Type') ?? '';
      receivedToken = req.headers.get('Token') ?? '';
      receivedAssistant = req.headers.get('ZenTao-Action-Assistant');
      const form = await req.formData();
      receivedObjectType = form.get('objectType');
      receivedObjectID = form.get('objectID');
      const file = form.get('file');
      if (file && typeof file !== 'string') {
        receivedFilename = file.name;
        receivedFileType = file.type;
        receivedContent = await file.text();
      }
      return Response.json({
        status: 'success',
        id: 42,
        url: '/file-read-42.txt',
        data: { id: 42, url: '/file-read-42.txt' },
      });
    });

    try {
      const client = new ZentaoClient({ baseUrl: server.url.toString(), token: 'upload-token' });
      const response = await request('file/create', {
        file: path,
        objectType: 'story',
        objectID: 7,
      }, { client, actionAssistant: { name: 'AI', info: 'upload' } });
      const data: FileCreateResult | undefined = response.data;

      expect(response.status).toBe('success');
      expect(response.writeOutcome).toBe('confirmed');
      expect(data).toEqual({ id: 42, url: '/file-read-42.txt' });
      expect(receivedContentType).toContain('multipart/form-data; boundary=');
      expect(receivedToken).toBe('upload-token');
      expect(receivedAssistant ?? '').toBe('AI <upload>');
      expect(String(receivedObjectType)).toBe('story');
      expect(String(receivedObjectID)).toBe('7');
      expect(receivedFilename).toBe('upload-note.txt');
      expect(receivedFileType).toStartWith('text/plain');
      expect(receivedContent).toBe(content);
    } finally {
      server.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test.each([
    [7, { id: 7 }],
    ['7', { id: 7 }],
    [{ status: 'success', data: 7 }, { id: 7 }],
    [{ data: '7' }, { id: 7 }],
    [{ status: 'success', id: '7', data: { url: '/7.png', title: 'image' } }, { id: 7, url: '/7.png', title: 'image' }],
    [{ status: 'success', url: '/7.png', data: { id: '7' } }, { id: 7, url: '/7.png' }],
  ] as const)('returns a numeric data.id for the upload receipt %p', async (receipt, expected) => {
    const server = createMockServer(() => Response.json(receipt));
    try {
      const client = new ZentaoClient(server.url.href);
      const params = { file: new Blob(['sample'], { type: 'image/png' }) };
      const upload = await request('file/create', params, { client, throwOnFail: true });
      expect(upload.writeOutcome).toBe('confirmed');
      expect(upload.data).toEqual(expected);
      expect(await request('file/create', params, { client, raw: true })).toEqual(receipt);
    } finally { server.stop(); }
  });

  test('accepts in-memory data with an explicit filename and content type', async () => {
    let receivedFilename = '';
    let receivedContent = '';
    let receivedRawBody = '';
    const server = createMockServer(async (req) => {
      receivedRawBody = await req.clone().text();
      const form = await req.formData();
      const file = form.get('file');
      if (file && typeof file !== 'string') {
        receivedFilename = file.name;
        receivedContent = await file.text();
      }
      return Response.json({ status: 'success', data: { id: 43 } });
    });

    try {
      const client = new ZentaoClient(server.url.toString());
      await request('file/create', {
        file: {
          data: new TextEncoder().encode('memory upload'),
          filename: 'memory.data',
          contentType: 'application/x-zentao-test',
        },
        objectType: 'bug',
        objectID: 8,
      }, { client });

      expect(receivedFilename).toBe('memory.data');
      expect(receivedRawBody).toContain('\r\nContent-Type: application/x-zentao-test\r\n');
      expect(receivedContent).toBe('memory upload');
    } finally {
      server.stop();
    }
  });

  test('uses multipart metadata for runtime-defined modules without action-name special cases', async () => {
    defineModules({
      name: 'artifact',
      actions: [{
        minVersion: ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'],
        name: 'publish',
        type: 'action',
        method: 'post',
        path: '/artifacts',
        resultType: 'object',
        requestBody: {
          type: 'object',
          mediaType: 'multipart/form-data',
          schema: {
            type: 'object',
            required: ['payload', 'label'],
            properties: {
              payload: { type: 'string', format: 'binary' },
              label: { type: 'string' },
            },
          },
        },
      }],
    });

    let receivedLabel: FormDataEntryValue | null = null;
    let receivedContent = '';
    const server = createMockServer(async (req) => {
      const form = await req.formData();
      receivedLabel = form.get('label');
      const file = form.get('payload');
      if (file && typeof file !== 'string') receivedContent = await file.text();
      return Response.json({ status: 'success', data: { id: 44 } });
    });

    try {
      const client = new ZentaoClient(server.url.toString());
      await request('artifact/publish', {
        payload: {
          data: new TextEncoder().encode('generic multipart'),
          filename: 'artifact.txt',
        },
        label: 'release',
      }, { client });

      expect(String(receivedLabel)).toBe('release');
      expect(receivedContent).toBe('generic multipart');
    } finally {
      server.stop();
    }
  });

  test('normalizes missing files and size-limit failures', async () => {
    setGlobalOptions({ version: '22.5' });
    const dir = mkdtempSync(join(tmpdir(), 'zentao-api-upload-errors-'));
    const path = join(dir, 'too-large.txt');
    writeFileSync(path, '1234');
    const client = new ZentaoClient('http://127.0.0.1:1');

    try {
      await expect(request('file/create', {
        file: join(dir, 'missing.txt'),
        objectType: 'story',
        objectID: 1,
      }, { client })).rejects.toMatchObject({ code: 'E_UPLOAD_FILE_NOT_FOUND' });

      await expect(request('file/create', {
        file: path,
        objectType: 'story',
        objectID: 1,
      }, { client, maxUploadBytes: 3 })).rejects.toMatchObject({ code: 'E_UPLOAD_FILE_TOO_LARGE' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
