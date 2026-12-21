import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { build as buildWithEsbuild } from 'esbuild';
import { build as buildWithVite } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function buildOrThrow(options: Parameters<typeof Bun.build>[0]): Promise<void> {
  const result = await Bun.build(options);
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error('Browser bundler smoke build failed.');
  }
}

const dir = mkdtempSync(join(tmpdir(), 'zentao-api-browser-smoke-'));

type Bundler = 'bun' | 'esbuild' | 'vite';

async function bundleConsumer(name: string, source: string, bundler: Bundler, minify = true): Promise<string> {
  const entry = join(dir, `${name}.ts`);
  const outdir = join(dir, bundler, name);
  const outfile = join(outdir, 'consumer.mjs');
  writeFileSync(entry, source);
  if (bundler === 'vite') {
    await buildWithVite({
      root: dir, configFile: false, logLevel: 'silent',
      build: { outDir: outdir, lib: { entry, formats: ['es'], fileName: () => 'consumer.mjs' }, minify },
    });
  } else if (bundler === 'esbuild') {
    await buildWithEsbuild({ entryPoints: [entry], outfile, bundle: true, platform: 'browser', format: 'esm', minify });
  } else {
    await buildOrThrow({ entrypoints: [entry], outdir, naming: 'consumer.mjs', target: 'browser', format: 'esm', minify });
  }
  return outfile;
}

try {
  // Resolve the published exports from a consumer outside the SDK's sideEffects scope.
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(root, join(dir, 'node_modules', 'zentao-api'), 'junction');
  const esmPath = await bundleConsumer('esm', [
    "export { ZentaoClient, VERSION, BUILD, request, createLink, extractFileIdFromUrl, extractFileIdsFromHtml, parseLink } from 'zentao-api/browser';",
    "export type { ActionAssistant, ClientRequestOptions, ResponseData, LinkProfile, CreateLinkOptions, ParseLinkOptions, ZentaoLink } from 'zentao-api/browser';",
  ].join('\n'), 'bun', false);
  const esmBundle = readFileSync(esmPath, 'utf8');
  assert(!/\bfrom\s+['"]node:/.test(esmBundle), 'Browser ESM bundle contains a static node: import.');
  assert(!/\brequire\(\s*['"]node:/.test(esmBundle), 'Browser ESM bundle contains a static node: require.');
  assert(esmBundle.includes('ZentaoClient'), 'Browser ESM bundle does not include SDK exports.');

  for (const bundler of ['bun', 'esbuild', 'vite'] as const) {
    const clientPath = await bundleConsumer('client-only', [
      "import { ZentaoClient } from 'zentao-api';",
      "export const connect = url => new ZentaoClient(url);",
    ].join('\n'), bundler);
    const { connect } = await import(pathToFileURL(clientPath).href);
    assert(connect('https://example.test').baseUrl === 'https://example.test/api.php/v2', `${bundler}: client-only import failed.`);
    assert(!readFileSync(clientPath, 'utf8').includes('/settings/workhours'), `${bundler}: client-only bundle includes registry initialization.`);

    const modulePath = await bundleConsumer('module-only', [
      "import { getModule } from 'zentao-api';",
      "export const settings = getModule('setting');",
    ].join('\n'), bundler);
    const { settings } = await import(pathToFileURL(modulePath).href);
    assert(settings?.actions.some((action: { name: string }) => action.name === 'workHours'), `${bundler}: getModule lost a built-in override.`);

    const requestPath = await bundleConsumer('request-only', [
      "import { request } from 'zentao-api';",
      "export const workHours = client => request('setting/workHours', {}, { client });",
    ].join('\n'), bundler);
    const { workHours } = await import(pathToFileURL(requestPath).href);
    const result = await workHours({
      getZentaoConfig: async () => ({ version: '23.0' }),
      request: async (path: string) => {
        assert(path === '/settings/workhours', `${bundler}: request resolved the wrong work hours path.`);
        return Response.json({ dailyWorkHours: 8, effortUnit: 'hour' });
      },
    });
    assert(result.data?.dailyWorkHours === 8, `${bundler}: request lost a built-in override.`);

    const readPath = await bundleConsumer('read-file-only', [
      "import { readFile } from 'zentao-api';",
      "export const download = client => readFile(1, { client, responseType: 'response' });",
    ].join('\n'), bundler);
    const { download } = await import(pathToFileURL(readPath).href);
    const { data, filename } = await download({
      getZentaoConfig: async () => ({ version: '23.0' }),
      request: async (path: string) => {
        if (path === '/files/1') return Response.json({ file: { id: 1, title: 'hello.txt' } });
        assert(path === '/files/1/read', `${bundler}: readFile resolved the wrong path.`);
        return new Response('hello');
      },
    });
    assert(filename === 'hello.txt' && !data.bodyUsed && await data.text() === 'hello', `${bundler}: readFile lost a built-in override.`);
  }

  const legacyBytes = Uint8Array.from({ length: 100_001 }, (_, index) => index % 256);
  let receivedBody: unknown;
  let receivedToken: string | undefined;
  let receivedAssistant: string | null = null;
  let requestCount = 0;
  const code = readFileSync(new URL(import.meta.resolve('zentao-api/browser/global')), 'utf8');
  const context = vm.createContext({
    window: {},
    self: {},
    console,
    setTimeout,
    clearTimeout,
    structuredClone,
    atob,
    btoa,
    ReadableStream,
    URL,
    URLSearchParams,
    AbortController,
    Headers,
    Response,
    ArrayBuffer,
    FormData,
    Blob,
    fetch: (_url: string, init?: RequestInit) => {
      requestCount++;
      if (new URL(_url).searchParams.get('mode') === 'getconfig') {
        assert(!new Headers(init?.headers).has('Token'), 'Configuration request must not attach Token.');
        assert(!new Headers(init?.headers).has('ZenTao-Action-Assistant'), 'Configuration request must not attach assistant metadata.');
        assert(init?.cache === 'no-store', 'Configuration request must bypass the HTTP cache.');
        assert(init?.credentials === 'omit', 'Configuration request must omit browser credentials.');
        return Promise.resolve(Response.json({ version: '23.0' }));
      }
      const headers = new Headers(init?.headers);
      receivedToken = headers.get('Token') ?? undefined;
      receivedAssistant = headers.get('ZenTao-Action-Assistant');
      receivedBody = init?.body;
      if (new URL(_url).pathname === '/api.php/v2/files/Zy1hYmM') {
        assert(!headers.has('Token') && init?.credentials !== 'omit', 'Same-site browser lookup changed credentials.');
        return Promise.resolve(Response.json({ file: { id: 1, title: 'image.png', gid: 'abc', objectType: 'doc', objectID: 7 } }));
      }
      if (new URL(_url).pathname === '/api.php/v2/files/1/read') {
        return Promise.resolve(new Response(new URL(_url).searchParams.get('stream') === '1'
          ? 'AP/DKA==' : new Uint8Array([0, 255, 195, 40])));
      }
      if (new URL(_url).pathname === '/api.php/v2/files/1/download') {
        assert(!new URL(_url).search, 'Legacy file downloads must not send stream.');
        return Promise.resolve(new Response(legacyBytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
      }
      return Promise.resolve(Response.json({ status: 'success' }));
    },
  });

  vm.runInContext(code, context);
  const api = (context as { ZentaoAPI?: typeof import('../src/index') }).ZentaoAPI;
  const esm = await import(pathToFileURL(esmPath).href);
  assert(api && api === context.window.ZentaoAPI, 'Browser global SDK is missing from window.');
  assert(api.VERSION === esm.VERSION && api.BUILD === esm.BUILD,
    'Browser global build metadata differs from the browser ESM package.');

  const linkProfile = {
    server: 'https://zentao.example.com/zentao',
    serverConfig: {
      version: '23.0', systemMode: 'ALM', sprintConcept: '0', sessionVar: 'zentaosid',
      requestType: 'GET', requestFix: '-', moduleVar: 'm', methodVar: 'f', viewVar: 't',
    },
  };
  const pageLink = api.createLink(linkProfile, { moduleName: 'bug', methodName: 'view', vars: 'bugID=7', relative: true });
  assert(pageLink === '/zentao/index.php?m=bug&f=view&bugID=7', 'Browser createLink did not use profile routing.');
  assert(api.parseLink(linkProfile, pageLink, { requestType: 'auto' }).vars?.[0][1] === '7', 'Browser parseLink did not parse GET parameters.');
  assert(api.extractFileIdFromUrl(`${linkProfile.server}/file-read-298.png`, linkProfile.server) === 298, 'Browser file ID extraction failed.');
  const [image] = api.extractFileIdsFromHtml('<img src="/?m=file&amp;f=read&amp;fileID=42">', linkProfile.server);
  assert(image?.[0] === '/?m=file&f=read&fileID=42' && image[1] === 42, 'Browser HTML image extraction failed.');
  api.setGlobalOptions({ relative: true });
  assert(api.createLink(linkProfile, { moduleName: 'bug', methodName: 'view', vars: 'bugID=7' }) === pageLink, 'Browser createLink did not inherit global relative.');
  assert(api.createLink(linkProfile, { moduleName: 'bug', methodName: 'view', vars: 'bugID=7', relative: false }) === `https://zentao.example.com${pageLink}`, 'Browser createLink did not honor explicit relative: false.');
  api.setGlobalOptions({ relative: undefined });
  assert(requestCount === 0, 'Link helpers must not make network requests.');

  const client = new api.ZentaoClient({
    baseUrl: 'https://zentao.example.com',
    token: 'browser-token',
    actionAssistant: 'Browser',
  });
  await api.request('file/create', {
    file: {
      data: new Blob(['hello'], { type: 'text/plain' }),
      filename: 'hello.txt',
    },
    objectType: 'story',
    objectID: 1,
  }, { client, actionAssistant: { name: 'AI', info: 'browser upload' } });

  assert(receivedBody instanceof FormData, 'Browser global high-level request did not build FormData.');
  assert(receivedToken === 'browser-token', 'Browser global request did not attach Token.');
  assert(receivedAssistant === 'AI <browser upload>', 'Browser global request did not serialize assistant metadata.');

  const content = await api.request('file/read', { fileID: 1 }, { client, pick: ['id'] });
  assert(content.data instanceof ArrayBuffer, 'Browser file/read did not preserve ArrayBuffer.');
  assert(Array.from(new Uint8Array(content.data)).join(',') === '0,255,195,40', 'Browser file/read changed binary content.');
  const base64 = await api.request('file/read', { id: 1, stream: '1' }, { client });
  assert(base64.data === 'AP/DKA==', 'Browser file/read did not preserve Base64 text.');

  const cookieClient = new api.ZentaoClient('https://zentao.example.com');
  const download = await api.readFile('file-ajaxQuery-Zy1hYmM=-doc-7-YWJj-editor.html', {
    client: cookieClient, responseType: 'response',
  });
  assert(receivedToken === undefined && download.fileID === 1 && !download.data.bodyUsed, 'Tokenless document download failed.');
  assert(Array.from(new Uint8Array(await download.data.arrayBuffer())).join(',') === '0,255,195,40', 'Browser stream changed bytes.');

  api.setGlobalOptions({ version: '22.7' });
  const legacy = await api.request('file/read', { fileID: 1, stream: 1 }, { client });
  assert(legacy.data === Buffer.from(legacyBytes).toString('base64'), 'Browser legacy download changed Base64 across chunk boundaries.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('✅ Browser bundler smoke test passed.');
