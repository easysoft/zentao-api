import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ZentaoClient,
  addProfile,
  deleteProfile,
  getAllProfiles,
  getGlobalOptions,
  getProfile,
  request,
  setGlobalOptions,
  switchProfile,
  type ServerConfig,
} from '../src/index';

function createMockServer(handler: (req: Request) => Response | Promise<Response>) {
  return Bun.serve({
    port: 0,
    fetch: handler,
  });
}

let tempHome = '';
let previousHome: string | undefined;

beforeEach(async () => {
  tempHome = mkdtempSync(join(tmpdir(), 'zentao-api-profiles-'));
  previousHome = process.env.HOME;
  process.env.HOME = tempHome;
  setGlobalOptions({
    client: undefined,
    recPerPage: undefined,
    limit: undefined,
    timeout: undefined,
    insecure: undefined,
    persistProfiles: undefined,
    actionAssistant: undefined,
    version: undefined,
    skipVersionCheckOnConfigError: undefined,
  });
});

afterEach(() => {
  setGlobalOptions({
    client: undefined,
    recPerPage: undefined,
    limit: undefined,
    timeout: undefined,
    insecure: undefined,
    persistProfiles: undefined,
    actionAssistant: undefined,
    version: undefined,
    skipVersionCheckOnConfigError: undefined,
  });
  if (previousHome === undefined) {
    delete process.env.HOME;
  } else {
    process.env.HOME = previousHome;
  }
  rmSync(tempHome, { recursive: true, force: true });
});

describe('persistent profiles', () => {
  test('wraps filesystem errors and keeps their original details', async () => {
    mkdirSync(join(tempHome, '.config/zentao/zentao.json'), { recursive: true });
    const readError = await getAllProfiles().catch(error => error);
    expect(readError.code).toBe('E_PROFILE_STORAGE_UNAVAILABLE');
    expect(readError.details.code).toBe('EISDIR');

    rmSync(join(tempHome, '.config/zentao'), { recursive: true });
    writeFileSync(join(tempHome, '.config/zentao'), 'blocked');
    const writeError = await addProfile({ server: 'https://audit.example.com', account: 'admin', token: 'token' })
      .catch(error => error);
    expect(writeError.code).toBe('E_PROFILE_STORAGE_UNAVAILABLE');
    expect(['ENOTDIR', 'EEXIST']).toContain(writeError.details.code);
    expect(readFileSync(join(tempHome, '.config/zentao'), 'utf8')).toBe('blocked');
  });

  test('isolates malformed entries without blocking valid profiles', async () => {
    const valid = await addProfile({ server: 'https://audit.example.com', account: 'admin', token: 'valid' });
    const file = join(tempHome, '.config/zentao/zentao.json');
    writeFileSync(file, JSON.stringify({ currentProfile: valid.key, profiles: [
      { ...valid, account: '   ' }, { ...valid, token: '' }, null, valid,
    ] }));
    expect(await getAllProfiles()).toEqual([valid]);
    expect(await getProfile(valid.key)).toEqual(valid);
    expect((await switchProfile(valid.key)).key).toBe(valid.key);
    await addProfile({ server: valid.server, account: 'dev', token: 'second' });
    expect(await deleteProfile(valid.key)).toBe(true);
    expect((await getAllProfiles()).map(profile => profile.account)).toEqual(['dev']);
    await expect(addProfile({ server: valid.server, account: ' ', token: 'invalid' }))
      .rejects.toMatchObject({ code: 'E_INVALID_PROFILE' });
  });

  test.each(['{invalid', 'null', '[]', '{}', '{"profiles":{}}', '{"profiles":[],"currentProfile":false}'])(
    'rejects invalid storage without overwriting it: %s', async text => {
      const valid = await addProfile({ server: 'https://audit.example.com', account: 'admin', token: 'valid' });
      const file = join(tempHome, '.config/zentao/zentao.json');
      writeFileSync(file, text);
      await expect(getAllProfiles()).rejects.toMatchObject({ code: 'E_PROFILE_STORAGE_INVALID' });
      await expect(addProfile(valid)).rejects.toMatchObject({ code: 'E_PROFILE_STORAGE_INVALID' });
      expect(readFileSync(file, 'utf8')).toBe(text);
    },
  );

  test('stores profiles on disk and uses account@server as profile key', async () => {
    await expect(getAllProfiles()).resolves.toEqual([]);

    const profile = await addProfile({
      server: 'https://zentao.example.com/',
      account: 'admin',
      token: 'token-1',
      user: { id: 1, realname: 'Admin' },
      config: { timeout: 5000 },
    });

    expect(profile.key).toBe('admin@https://zentao.example.com');
    await expect(getAllProfiles()).resolves.toEqual([
      expect.objectContaining({
        key: 'admin@https://zentao.example.com',
        server: 'https://zentao.example.com',
        account: 'admin',
        token: 'token-1',
        user: { id: 1, realname: 'Admin' },
      }),
    ]);
    await expect(getProfile('admin@https://zentao.example.com')).resolves.toEqual(expect.objectContaining({
      token: 'token-1',
    }));

    const stored = JSON.parse(readFileSync(join(tempHome, '.config/zentao/zentao.json'), 'utf8'));
    expect(stored.currentProfile).toBe('admin@https://zentao.example.com');
    expect(stored.profiles).toEqual([
      expect.objectContaining({
        server: 'https://zentao.example.com',
        account: 'admin',
        token: 'token-1',
      }),
    ]);
    expect(stored.profiles[0].key).toBeUndefined();
    expect(statSync(join(tempHome, '.config/zentao')).mode & 0o777).toBe(0o700);
    expect(statSync(join(tempHome, '.config/zentao/zentao.json')).mode & 0o777).toBe(0o600);
  });

  test('returns independent JSON data and rejects an unserializable replacement before writing', async () => {
    const input = {
      server: 'https://profile.example', account: 'admin', token: 'original',
      config: { pagers: { bug: 10 } },
      extra: { date: new Date('2020-01-01T00:00:00Z'), omitted: undefined },
    };
    const record = await addProfile(input);
    input.config.pagers.bug = 20;
    expect(record.config?.pagers?.bug).toBe(10);
    expect(record.extra).toEqual({ date: '2020-01-01T00:00:00.000Z' });
    record.config!.pagers!.bug = 30;
    expect((await getProfile())?.config?.pagers?.bug).toBe(10);

    const file = join(tempHome, '.config/zentao/zentao.json');
    const original = readFileSync(file, 'utf8');
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(addProfile({ ...input, token: 'replacement', extra: cyclic }))
      .rejects.toMatchObject({ code: 'E_PROFILE_STORAGE_UNAVAILABLE' });
    expect(readFileSync(file, 'utf8')).toBe(original);
  });

  test('preserves the JSON conversion and site keys of legacy storage', async () => {
    const dir = join(tempHome, '.config/zentao');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'zentao.json'), '{"profiles":[{"server":"https://profile.example/api.php/v2/./","account":" admin ","token":" token ","extra":[1e309,-0],"key":"stale"}]}');
    const [record] = await getAllProfiles();
    expect(record).toEqual({
      server: 'https://profile.example', account: 'admin', token: 'token',
      key: 'admin@https://profile.example', extra: [null, 0],
    });
  });

  test('concurrent SDK processes preserve profiles in the shared store', async () => {
    const script = join(tempHome, 'profile-worker.ts');
    writeFileSync(script, `
      import { addProfile } from ${JSON.stringify(new URL('../src/index.ts', import.meta.url).href)};
      const [prefix, expectedHome] = process.argv.slice(2);
      if (process.env.HOME !== expectedHome) throw new Error('Profile test storage is not isolated.');
      for (let index = 0; index < 10; index++) await addProfile({
        server: 'https://audit.example.com', account: prefix + index, token: 'test-token',
      });
    `);
    const children = ['first-', 'second-'].map(prefix => Bun.spawn({
      cmd: [process.execPath, script, prefix, tempHome], env: { ...process.env },
      stdin: 'ignore', stdout: 'pipe', stderr: 'pipe',
    }));
    try {
      const results = await Promise.all(children.map(async child => ({
        code: await child.exited, error: await new Response(child.stderr).text(),
      })));
      expect(results).toEqual([{ code: 0, error: '' }, { code: 0, error: '' }]);
      const accounts = (await getAllProfiles()).map(profile => profile.account);
      expect(new Set(accounts).size).toBe(20);
    } finally {
      for (const child of children) if (child.exitCode === null) child.kill();
      await Promise.all(children.map(child => child.exited));
    }
  });

  test('switches and deletes the current profile', async () => {
    await addProfile({ server: 'https://one.example.com', account: 'admin', token: 'one' });
    await addProfile({ server: 'https://two.example.com', account: 'dev', token: 'two' });

    await switchProfile('admin@https://one.example.com');

    await expect(getProfile()).resolves.toEqual(expect.objectContaining({
      key: 'admin@https://one.example.com',
      token: 'one',
    }));

    await expect(deleteProfile('admin@https://one.example.com')).resolves.toBe(true);
    await expect(getProfile()).resolves.toEqual(expect.objectContaining({
      key: 'dev@https://two.example.com',
      token: 'two',
    }));
    await expect(deleteProfile('missing@https://two.example.com')).resolves.toBe(false);
  });

  test('creates a client from the current profile', async () => {
    let receivedToken: string | null = null;
    const server = createMockServer((req) => {
      receivedToken = req.headers.get('Token');
      return Response.json({ status: 'success' });
    });

    try {
      await addProfile({
        server: server.url.toString(),
        account: 'admin',
        token: 'saved-token',
        config: { timeout: 1234, insecure: false },
      });

      const client = await ZentaoClient.fromProfile();
      await client.get('/products');

      expect(client.siteUrl).toBe(server.url.toString().replace(/\/$/, ''));
      expect(receivedToken ?? '').toBe('saved-token');
    } finally {
      server.stop();
    }
  });

  test('restores a profile without changing storage or the global client when activation is disabled', async () => {
    let receivedToken: string | null = null;
    const server = createMockServer(req => {
      receivedToken = req.headers.get('Token');
      return Response.json({ status: 'success' });
    });
    try {
      const first = await addProfile({ server: server.url.toString(), account: 'first', token: 'first-token',
        serverConfig: savedConfig('22.5'), serverConfigFetchedAt: new Date().toISOString(), config: { timeout: 3000 } });
      const second = await addProfile({ server: server.url.toString(), account: 'second', token: 'second-token' });
      const globalClient = ZentaoClient.init({ baseUrl: server.url.toString(), token: 'global-token' });
      const file = join(tempHome, '.config/zentao/zentao.json');
      const before = readFileSync(file, 'utf8');
      const client = await ZentaoClient.fromProfile(first.key, { activate: false });
      expect(getGlobalOptions().client).toBe(globalClient);
      expect((await getProfile())!.key).toBe(second.key);
      expect(await client.getZentaoConfig()).toEqual(first.serverConfig!);
      await client.get('/products');
      expect(receivedToken ?? '').toBe('first-token');
      expect(readFileSync(file, 'utf8')).toBe(before);
      await expect(ZentaoClient.fromProfile('missing', { activate: false }))
        .rejects.toMatchObject({ code: 'E_PROFILE_NOT_FOUND' });
    } finally { server.stop(true); }
  });

  test('persists successful logins when enabled in global options', async () => {
    const assistants: Array<string | null> = [];
    const server = createMockServer((req) => {
      assistants.push(req.headers.get('ZenTao-Action-Assistant'));
      if (new URL(req.url).pathname.endsWith('/users/login')) {
        return Response.json({
          status: 'success',
          token: 'login-token',
          user: { id: 1, account: 'admin', realname: 'Admin' },
        });
      }
      if (new URL(req.url).searchParams.get('mode') === 'getconfig') return Response.json({ version: '22.5' });
      return Response.json({ status: 'success' });
    });

    try {
      setGlobalOptions({ persistProfiles: true, actionAssistant: 'Global' });
      const client = new ZentaoClient({ baseUrl: server.url.toString(), timeout: 3210, actionAssistant: { name: 'Client' } });

      await client.login('admin', 'secret');

      await expect(getProfile()).resolves.toEqual(expect.objectContaining({
        key: `admin@${server.url.toString().replace(/\/$/, '')}`,
        token: 'login-token',
        user: { id: 1, account: 'admin', realname: 'Admin' },
        config: expect.objectContaining({ timeout: 3210 }),
        serverConfig: { version: '22.5' },
        serverConfigFetchedAt: expect.any(String),
      }));
      expect((await getProfile())!.config).toEqual({ timeout: 3210 });
      setGlobalOptions({ actionAssistant: undefined });
      const restored = await ZentaoClient.fromProfile();
      await restored.get('/products');
      expect(assistants).toEqual(['Global', null, null]);
    } finally {
      server.stop();
    }
  });

  test('persists effective transport preferences with the same precedence as requests', async () => {
    const server = createMockServer(req => new URL(req.url).pathname.endsWith('/users/login')
      ? Response.json({ status: 'success', token: 'token' })
      : Response.json({ version: '22.5' }));
    try {
      setGlobalOptions({ persistProfiles: true, timeout: 5000, insecure: false });
      const client = new ZentaoClient({ baseUrl: server.url.toString(), timeout: 1, insecure: true });
      await client.login('admin', 'secret');
      expect((await getProfile())!.config).toEqual({ timeout: 5000, insecure: false });

      // Disabling the timeout and TLS bypass must survive persistence as explicit values.
      setGlobalOptions({ timeout: 0 });
      await client.login('admin', 'secret');
      expect((await getProfile())!.config).toEqual({ timeout: 0, insecure: false });
      setGlobalOptions({ timeout: undefined, insecure: undefined });
      const restored = await ZentaoClient.fromProfile();
      await restored.login('admin', 'secret');
      expect((await getProfile())!.config).toEqual({ timeout: 0, insecure: false });
    } finally { server.stop(true); }
  });

  test('relogin preserves application preferences and replaces session data without changing other profiles', async () => {
    let provideDetails = true;
    const server = createMockServer(req => new URL(req.url).pathname.endsWith('/users/login')
      ? Response.json({ status: 'success', token: 'new-token', user: provideDetails ? { id: 2 } : undefined })
      : provideDetails ? Response.json({ version: '22.5' }) : new Response('Unavailable', { status: 503 }));
    try {
      const first = await addProfile({ server: server.url.toString(), account: 'admin', token: 'old-token',
        user: { id: 1 }, loginTime: '2020-01-01T00:00:00.000Z', serverConfig: savedConfig('22.0'),
        config: { lang: 'zh-cn', pagers: { bug: 20 }, timeout: 1000, insecure: false }, custom: { keep: true } });
      const second = await addProfile({ server: server.url.toString(), account: 'dev', token: 'other-token' });
      setGlobalOptions({ persistProfiles: true });
      const client = new ZentaoClient({ baseUrl: server.url.toString(), timeout: 5000 });
      await client.login('admin', 'secret');
      const saved = (await getProfile())!;
      expect(saved).toMatchObject({ key: first.key, token: 'new-token', user: { id: 2 },
        serverConfig: { version: '22.5' }, custom: { keep: true },
        config: { lang: 'zh-cn', pagers: { bug: 20 }, timeout: 5000, insecure: false } });
      expect(saved.loginTime).not.toBe(first.loginTime);
      expect(await getProfile(second.key)).toEqual(second);

      provideDetails = false;
      setGlobalOptions({ skipVersionCheckOnConfigError: true });
      await client.login('admin', 'secret');
      const withoutDetails = (await getProfile(first.key))!;
      expect(withoutDetails.user).toBeUndefined();
      expect(withoutDetails.serverConfig).toBeUndefined();
      expect(withoutDetails.serverConfigFetchedAt).toBeUndefined();
      expect(withoutDetails.config).toEqual(saved.config);
      expect(withoutDetails.custom).toEqual(saved.custom);

      // Explicit addProfile still replaces the entire record.
      await addProfile({ server: first.server, account: first.account, token: 'replacement' });
      const replacement = (await getProfile(first.key))!;
      expect(replacement.config).toBeUndefined();
      expect(replacement.custom).toBeUndefined();
    } finally { server.stop(true); }
  });
});

function savedConfig(version: string): ServerConfig {
  return { version, systemMode: 'ALM', sprintConcept: '0', requestType: 'GET', requestFix: '-',
    moduleVar: 'm', methodVar: 'f', viewVar: 't', sessionVar: 'zentaosid' };
}

describe('profile server configuration cache', () => {
  test('anonymous discovery does not create or read profiles even when persistence is enabled', async () => {
    const server = createMockServer(() => Response.json(savedConfig('22.5')));
    try {
      setGlobalOptions({ persistProfiles: true });
      const client = new ZentaoClient(server.url.toString());
      const file = join(tempHome, '.config/zentao/zentao.json');
      await expect(client.getZentaoConfig()).resolves.toMatchObject({ version: '22.5' });
      expect(existsSync(file)).toBe(false);

      mkdirSync(join(tempHome, '.config/zentao'), { recursive: true });
      writeFileSync(file, '{invalid');
      await expect(client.getZentaoConfig({ forceRefresh: true })).resolves.toMatchObject({ version: '22.5' });
      expect(readFileSync(file, 'utf8')).toBe('{invalid');
    } finally { server.stop(true); }
  });

  test.each([
    ['fresh', 1000, 0],
    ['exactly one day', 86_400_000, 0],
    ['older than one day', 86_400_001, 1],
    ['future timestamp', -1000, 1],
    ['missing timestamp', undefined, 1],
    ['invalid timestamp', 'invalid', 1],
  ] as const)('restores profiles with %s', async (_label, age, expectedFetches) => {
    const now = Date.now();
    const clock = spyOn(Date, 'now').mockReturnValue(now);
    const fetchedAt = typeof age === 'number' ? new Date(now - age).toISOString() : age;
    let configs = 0;
    const server = createMockServer(req => {
      if (new URL(req.url).searchParams.has('mode')) {
        configs++;
        return Response.json(savedConfig('biz13.5'));
      }
      return Response.json({ status: 'success', products: [] });
    });
    try {
      setGlobalOptions({ persistProfiles: true });
      await addProfile({ server: server.url.toString(), account: 'admin', token: 'token',
        serverConfig: savedConfig('biz13.0'), serverConfigFetchedAt: fetchedAt });
      const client = await ZentaoClient.fromProfile();
      await request('product/list', {}, { client });
      expect(configs).toBe(expectedFetches);
      expect((await getProfile())!.serverConfig!.version).toBe(expectedFetches ? 'biz13.5' : 'biz13.0');
      if (!expectedFetches) expect((await getProfile())!.serverConfigFetchedAt).toBe(fetchedAt);
    } finally { clock.mockRestore(); server.stop(true); }
  });

  test('missing config refreshes despite a recent timestamp', async () => {
    let configs = 0;
    const server = createMockServer(() => { configs++; return Response.json(savedConfig('22.5')); });
    try {
      await addProfile({ server: server.url.toString(), account: 'admin', token: 'token',
        serverConfigFetchedAt: new Date().toISOString() });
      const client = await ZentaoClient.fromProfile();
      await expect(client.getZentaoConfig()).resolves.toMatchObject({ version: '22.5' });
      expect(configs).toBe(1);
    } finally { server.stop(true); }
  });

  test('updates only the bound profile, respects persistence and does not recreate deleted profiles', async () => {
    let version = 'biz13.5';
    const server = createMockServer(() => Response.json(savedConfig(version)));
    try {
      const first = await addProfile({ server: server.url.toString(), account: 'admin', token: 'first',
        serverConfig: savedConfig('biz13.0'), serverConfigFetchedAt: '2020-01-01T00:00:00.000Z',
        config: { lang: 'zh-cn' }, custom: { keep: true }, user: { id: 1 } });
      const second = await addProfile({ server: server.url.toString(), account: 'dev', token: 'second',
        serverConfig: savedConfig('biz13.0'), serverConfigFetchedAt: '2020-01-02T00:00:00.000Z' });
      const client = await ZentaoClient.fromProfile(first.key);
      await switchProfile(second.key);
      const beforeFirst = (await getProfile(first.key))!;
      const beforeSecond = (await getProfile(second.key))!;
      setGlobalOptions({ persistProfiles: true });
      await Promise.all([client.getZentaoConfig(), client.getZentaoConfig()]);
      expect(await getProfile()).toEqual(beforeSecond);
      expect(await getProfile(first.key)).toEqual({ ...beforeFirst,
        serverConfig: savedConfig('biz13.5'), serverConfigFetchedAt: expect.any(String) });
      const refreshed = await getProfile(first.key);
      setGlobalOptions({ persistProfiles: false });
      version = 'biz13.6';
      expect((await client.getZentaoConfig({ forceRefresh: true })).version).toBe('biz13.6');
      expect(await getProfile(first.key)).toEqual(refreshed);
      setGlobalOptions({ persistProfiles: true });
      await deleteProfile(first.key);
      await client.getZentaoConfig({ forceRefresh: true });
      expect(await getProfile(first.key)).toBeUndefined();
      expect(await getProfile()).toEqual(beforeSecond);
    } finally { server.stop(true); }
  });

  test('leaves an expired timestamp unchanged on discovery failure and retries successfully', async () => {
    let unavailable = true;
    let configs = 0;
    const server = createMockServer(req => {
      if (new URL(req.url).searchParams.has('mode')) {
        configs++;
        return unavailable ? new Response('Unavailable', { status: 503 }) : Response.json(savedConfig('22.5'));
      }
      return Response.json({ status: 'success', products: [] });
    });
    try {
      setGlobalOptions({ persistProfiles: true });
      const profile = await addProfile({ server: server.url.toString(), account: 'admin', token: 'token',
        serverConfig: savedConfig('22.0'), serverConfigFetchedAt: '2020-01-01T00:00:00.000Z' });
      const client = await ZentaoClient.fromProfile();
      await request('product/list', {}, { client, skipVersionCheckOnConfigError: true });
      expect((await getProfile())!.serverConfigFetchedAt).toBe(profile.serverConfigFetchedAt);
      unavailable = false;
      await request('product/list', {}, { client });
      expect(configs).toBe(2);
      expect((await getProfile())!.serverConfig!.version).toBe('22.5');
    } finally { server.stop(true); }
  });

  test('does not swallow profile storage errors when discovery failures may be skipped', async () => {
    let businessCalls = 0;
    const server = createMockServer(req => {
      if (!new URL(req.url).searchParams.has('mode')) businessCalls++;
      return Response.json(savedConfig('22.5'));
    });
    try {
      setGlobalOptions({ persistProfiles: true, skipVersionCheckOnConfigError: true });
      await addProfile({ server: server.url.toString(), account: 'admin', token: 'token' });
      const client = await ZentaoClient.fromProfile();
      writeFileSync(join(tempHome, '.config/zentao/zentao.json'), '{invalid');
      await expect(request('product/list', {}, { client })).rejects.toMatchObject({ code: 'E_PROFILE_STORAGE_INVALID' });
      expect(businessCalls).toBe(0);
    } finally { server.stop(true); }
  });

  test('an invalid login response preserves the active token and saved profile', async () => {
    const tokens: Array<string | null> = [];
    const server = createMockServer(req => {
      const url = new URL(req.url);
      if (url.pathname.endsWith('/users/login')) return Response.json({ status: 'success', token: 123 });
      if (url.searchParams.has('mode')) return Response.json(savedConfig('22.5'));
      tokens.push(req.headers.get('Token'));
      return Response.json({ status: 'success' });
    });
    try {
      setGlobalOptions({ persistProfiles: true, skipVersionCheckOnConfigError: true });
      const first = await addProfile({ server: server.url.toString(), account: 'first', token: 'old-token' });
      const client = await ZentaoClient.fromProfile(first.key);
      const before = await getProfile();
      await expect(client.login('second', 'password')).rejects.toMatchObject({ code: 'E_INVALID_LOGIN_RESPONSE' });
      expect(await getAllProfiles()).toHaveLength(1);
      expect(await getProfile()).toEqual(before);
      await client.get('/products');
      expect(tokens).toEqual(['old-token']);
    } finally { server.stop(true); }
  });

  test('does not save failed logins or update a previously bound account during another login', async () => {
    let unavailable = true;
    const server = createMockServer(req => {
      if (new URL(req.url).pathname.endsWith('/users/login')) return Response.json({ status: 'success', token: 'new-token' });
      return unavailable ? new Response('Unavailable', { status: 503 }) : Response.json(savedConfig('max8.5'));
    });
    try {
      setGlobalOptions({ persistProfiles: true, version: '22.5' });
      const first = await addProfile({ server: server.url.toString(), account: 'first', token: 'old-token',
        serverConfig: savedConfig('max8.0'), serverConfigFetchedAt: '2020-01-01T00:00:00.000Z' });
      const client = await ZentaoClient.fromProfile(first.key);
      const before = await getProfile(first.key);
      await expect(client.login('second', 'password')).rejects.toMatchObject({ code: 'E_HTTP_ERROR' });
      expect(await getAllProfiles()).toHaveLength(1);
      expect(await getProfile(first.key)).toEqual(before);
      unavailable = false;
      await client.login('second', 'password');
      expect(await getProfile(first.key)).toEqual(before);
      expect(await getProfile()).toMatchObject({ account: 'second', token: 'new-token',
        serverConfig: savedConfig('max8.5'), serverConfigFetchedAt: expect.any(String) });
    } finally { server.stop(true); }
  });
});
