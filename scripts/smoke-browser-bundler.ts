import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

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
const entries = mkdtempSync(join(root, '.browser-smoke-'));

// Keep fixture entries inside the package so imports resolve its published export map.
async function bundleConsumer(name: string, source: string, minify = true): Promise<string> {
  const entry = join(entries, `${name}.ts`);
  writeFileSync(entry, source);
  await buildOrThrow({ entrypoints: [entry], outdir: dir, target: 'browser', format: 'esm', minify });
  return join(dir, `${name}.js`);
}

try {
  const esmPath = await bundleConsumer('esm', [
    "export { ZentaoClient, VERSION, BUILD, request, createLink, extractFileIdFromUrl, extractFileIdsFromHtml, parseLink } from 'zentao-api/browser';",
    "export type { ActionAssistant, ClientRequestOptions, ResponseData, LinkProfile, CreateLinkOptions, ParseLinkOptions, ZentaoLink } from 'zentao-api/browser';",
  ].join('\n'), false);
  const esmBundle = readFileSync(esmPath, 'utf8');
  assert(!/\bfrom\s+['"]node:/.test(esmBundle), 'Browser ESM bundle contains a static node: import.');
  assert(!/\brequire\(\s*['"]node:/.test(esmBundle), 'Browser ESM bundle contains a static node: require.');
  assert(esmBundle.includes('ZentaoClient'), 'Browser ESM bundle does not include SDK exports.');

  const clientPath = await bundleConsumer('client-only', [
    "import { ZentaoClient } from 'zentao-api';",
    "export const connect = url => new ZentaoClient(url);",
  ].join('\n'));
  assert(!readFileSync(clientPath, 'utf8').includes('/settings/workhours'), 'Client-only bundle includes registry initialization.');

  const requestPath = await bundleConsumer('request-only', [
    "import { request } from 'zentao-api';",
    "export const workHours = client => request('setting/workHours', {}, { client });",
  ].join('\n'));
  const { workHours } = await import(pathToFileURL(requestPath).href);
  const settings = await workHours({
    getZentaoConfig: async () => ({ version: '23.0' }),
    request: async (path: string) => {
      assert(path === '/settings/workhours', 'Bundled request did not resolve the work hours action.');
      return Response.json({ dailyWorkHours: 8, effortUnit: 'hour' });
    },
  });
  assert(settings.data?.dailyWorkHours === 8, 'Bundled request did not apply the built-in work hours override.');

  await buildOrThrow({
    entrypoints: ['src/browser-global.ts'],
    outdir: join(dir, 'global'),
    target: 'browser',
    format: 'iife',
    globalName: 'ZentaoAPI',
    define: {
      __ZENTAO_API_BUILD__: JSON.stringify('2026-01-01T00:00:00.000Z'),
      __ZENTAO_API_VERSION__: JSON.stringify('0.0.0-smoke'),
    },
  } as Parameters<typeof Bun.build>[0]);

  let receivedBody: unknown;
  let receivedToken: string | undefined;
  let receivedAssistant: string | null = null;
  let requestCount = 0;
  const code = readFileSync(join(dir, 'global', 'browser-global.js'), 'utf8');
  const context = vm.createContext({
    window: {},
    self: {},
    console,
    setTimeout,
    clearTimeout,
    structuredClone,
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
      if (new URL(_url).pathname === '/api.php/v2/files/1/read') {
        return Promise.resolve(new Response(new URL(_url).searchParams.get('stream') === '1'
          ? 'AP/DKA==' : new Uint8Array([0, 255, 195, 40])));
      }
      return Promise.resolve(Response.json({ status: 'success' }));
    },
  });

  vm.runInContext(code, context);
  const api = (context as { ZentaoAPI?: typeof import('../src/index') }).ZentaoAPI;
  assert(api?.VERSION === '0.0.0-smoke', 'Browser global VERSION was not injected.');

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
} finally {
  rmSync(entries, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
}

console.log('✅ Browser bundler smoke test passed.');
