import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import {
  ZentaoClient, defineModules, defineModuleActions, extendModuleAction, exportRegistry,
  getModule, getModuleAction, getModuleActionParams, getModuleNames, isModuleName,
  request, setGlobalOptions, getGlobalOptions, supportsFileBinding, type ModuleAction,
} from '../src/index';
import { resetModuleDefinitions } from '../src/modules/registry';
import { parseZentaoVersion, supportsZentaoVersion, validateMinVersion } from '../src/misc/zentao-version';

const oldVersions = ['22.0', 'biz13.0', 'max8.0', 'ipd5.0'];
const biz1271Versions = ['22.0', 'biz12.7.1', 'max8.0', 'ipd5.0'];
const testtaskVersions = ['22.2', 'biz13.2', 'max8.2', 'ipd5.2'];
const newVersions = ['22.5', 'biz13.5', 'max8.5', 'ipd5.5'];
const latestVersions = ['22.7', 'biz13.7', 'max8.7', 'ipd5.7'];
const fileReadVersions = ['22.5', 'biz14.0', 'max9.0', 'ipd6.0'];
const version23 = ['23.0', 'biz14.0', 'max9.0', 'ipd6.0'];

afterEach(() => {
  resetModuleDefinitions();
  setGlobalOptions({ client: undefined, version: undefined, skipVersionCheckOnConfigError: undefined,
    persistProfiles: undefined, timeout: undefined, insecure: undefined, autoFill: undefined });
});

describe('ZenTao versions and registry filtering', () => {
  test('the binding capability matches uid validation in every edition independently of file/read', async () => {
    extendModuleAction('file', 'read', { minVersion: ['99.0'] });
    const client = new ZentaoClient('https://zentao.test');
    const transport = spyOn(client, 'request').mockResolvedValue({ status: 'success', id: 1 });
    try {
      for (const [i, minimum] of version23.entries()) {
        setGlobalOptions({ version: latestVersions[i] });
        expect(await supportsFileBinding()).toBe(false);
        expect(await supportsFileBinding({ version: minimum })).toBe(true);
        expect(await supportsFileBinding({ version: minimum + '.1' })).toBe(true);
        const params = { file: new Blob(['test']), uid: 'binding-check' };
        await expect(request('file/create', params, { client })).rejects.toMatchObject({
          code: 'E_UNSUPPORTED_ZENTAO_VERSION', params: { action: 'file/create', version: latestVersions[i] },
        });
        setGlobalOptions({ version: minimum });
        await request('file/create', params, { client });
      }
      expect(transport).toHaveBeenCalledTimes(4);
      await expect(supportsFileBinding({ version: '23.0-rc1' })).rejects.toMatchObject({ code: 'E_INVALID_ZENTAO_VERSION' });
    } finally { transport.mockRestore(); }
  });

  test('binding discovery uses cached configuration and reports an unknown version only on an allowed config failure', async () => {
    const paths: string[] = [];
    let status = 200;
    let version = 'ipd5.9';
    const server = Bun.serve({ port: 0, fetch(req) {
      const url = new URL(req.url);
      paths.push(url.pathname + url.search);
      return Response.json({ version }, { status });
    } });
    try {
      const client = new ZentaoClient(server.url.toString());
      setGlobalOptions({ client, version: 'ipd6.0' });
      expect(await supportsFileBinding()).toBe(true);
      expect(paths).toEqual([]);
      expect(await supportsFileBinding({ forceRefreshConfig: true })).toBe(false);
      expect(getGlobalOptions().version).toBe('ipd6.0');
      setGlobalOptions({ version: undefined });
      expect(await supportsFileBinding()).toBe(false);
      expect(paths).toEqual(['/?mode=getconfig']);

      status = 503;
      await expect(supportsFileBinding({ forceRefreshConfig: true })).rejects.toMatchObject({ code: 'E_HTTP_ERROR' });
      const skip = { forceRefreshConfig: true, skipVersionCheckOnConfigError: true };
      expect(await supportsFileBinding(skip)).toBeUndefined();
      status = 200;
      version = 'ipd6.0-beta';
      await expect(supportsFileBinding(skip)).rejects.toMatchObject({ code: 'E_INVALID_ZENTAO_VERSION' });
      expect(paths).toEqual(Array(4).fill('/?mode=getconfig'));
    } finally { server.stop(true); }
  });

  test.each([
    ['22.4', false], ['22.5', true], ['22.5.0', true], ['22.5.1', true], ['22.10', true],
    ['biz13.4', false], ['biz13.5', true], ['biz13.10', true],
    ['max8.4', false], ['max8.5', true], ['max9.0', true],
    ['ipd5.4', false], ['ipd5.5', true], ['ipd6.0', true], [' BIZ13.5 ', true],
  ])('compares %s within its edition', (version, supported) => {
    expect(supportsZentaoVersion(parseZentaoVersion(version), newVersions)).toBe(supported);
  });

  test('rejects unsupported edition and malformed versions', () => {
    expect(supportsZentaoVersion(parseZentaoVersion('biz99'), ['22.0'])).toBe(false);
    for (const version of ['', 'pro13.5', '22.5-beta1', '22.5rc1', '22..5', '-22.5', '22.5x', 'Infinity', '9007199254740992']) {
      expect(() => getModule('missing', { version })).toThrow(expect.objectContaining({ code: 'E_INVALID_ZENTAO_VERSION' }));
      expect(() => getModuleNames({ version })).toThrow(expect.objectContaining({ code: 'E_INVALID_ZENTAO_VERSION' }));
    }
  });

  test('requires valid non-empty minima at every registry write entry', () => {
    const action: ModuleAction = { name: 'sample', type: 'get', path: '/sample', minVersion: ['22.0'] };
    for (const minVersion of [undefined, [], Array(1), ['22.0', '22.5'], ['biz13.0', 'BIZ13.5'], ['unknown1'], [22]]) {
      const invalid = { ...action, minVersion } as unknown as ModuleAction;
      expect(() => validateMinVersion(minVersion)).toThrow(expect.objectContaining({ code: 'E_INVALID_ACTION_DEFINITION' }));
      expect(() => defineModules({ name: 'invalid', actions: [invalid] })).toThrow('Invalid module action');
      expect(() => defineModuleActions('product', invalid)).toThrow('Invalid module action');
      expect(() => extendModuleAction('product', 'get', () => invalid)).toThrow('Invalid module action');
    }
    expect(() => extendModuleAction('product', 'get', { minVersion: [] })).toThrow('Invalid module action');
    expect(getModule('invalid')).toBeUndefined();
  });

  test('assigns historical, db, knowledge and coder version cohorts including builtin overrides', () => {
    const actions = getModuleNames().flatMap(name => getModule(name)!.actions);
    expect(actions).toHaveLength(392);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(oldVersions))).toHaveLength(105);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(biz1271Versions))).toHaveLength(23);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(testtaskVersions))).toHaveLength(2);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(newVersions))).toHaveLength(125);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(latestVersions))).toHaveLength(133);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(fileReadVersions))).toHaveLength(1);
    expect(actions.filter(action => JSON.stringify(action.minVersion) === JSON.stringify(version23))).toHaveLength(2);
    expect(getModule('db')!.actions.every(action => JSON.stringify(action.minVersion)
      === JSON.stringify(latestVersions))).toBe(true);
    for (const [moduleName, actionName] of [['space', 'list'], ['repo', 'list'], ['repo', 'create'], ['product', 'repos'], ['my', 'createSSH']]) {
      for (const version of ['22.6', 'biz13.6', 'max8.6', 'ipd5.6']) {
        expect(getModuleAction(moduleName, actionName, { version })).toBeUndefined();
      }
      for (const version of ['22.7', 'biz13.7', 'max8.7', 'ipd5.7']) {
        expect(getModuleAction(moduleName, actionName, { version })).toBeDefined();
      }
    }
    for (const name of ['knowledgelib', 'knowledge', 'process', 'auditplan', 'nc', 'opportunity',
      'deliverable', 'baseline', 'change', 'relation', 'workflowgroup', 'resourcecalendar', 'weekly']) {
      expect(getModule(name)!.actions.every(action => JSON.stringify(action.minVersion)
        === JSON.stringify(latestVersions))).toBe(true);
      for (const version of ['22.6', 'biz13.6', 'max8.6', 'ipd5.6']) {
        expect(getModule(name, { version })).toBeUndefined();
      }
      for (const version of latestVersions) {
        expect(getModule(name, { version })).toBeDefined();
      }
    }
    for (const name of ['productplan', 'epic', 'requirement', 'release']) {
      expect(getModuleAction(name, 'update')!.minVersion).toEqual(oldVersions);
    }
    expect(getModuleAction('file', 'create')!.minVersion).toEqual(oldVersions);
    expect(getModuleAction('story', 'getGrades')!.minVersion).toEqual(newVersions);
    expect(exportRegistry().story.actions.find(action => action.name === 'getGrades')!.minVersion).toEqual(newVersions);
  });

  test('enforces builtin action version boundaries without raising the upload minimum', async () => {
    resetModuleDefinitions();
    const client = new ZentaoClient('http://zentao.invalid');
    const transport = spyOn(client, 'request').mockRejectedValue(new Error('Unexpected request'));
    try {
      for (const [module, action, minimums, previous] of [
        ['system', 'get', ['22.4', 'biz13.4', 'max8.4', 'ipd5.4'], ['22.3', 'biz13.3', 'max8.3', 'ipd5.3']],
        ['task', 'get', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['task', 'start', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['task', 'finish', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['testcase', 'get', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['testcase', 'update', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['testcase', 'delete', biz1271Versions, ['21.9', 'biz12.7', 'max7.9', 'ipd4.9']],
        ['testcase', 'create', oldVersions, ['21.9', 'biz12.9', 'max7.9', 'ipd4.9']],
        ['story', 'submitReview', oldVersions, ['21.9', 'biz12.9', 'max7.9', 'ipd4.9']],
        ['story', 'review', latestVersions, ['22.6', 'biz13.6', 'max8.6', 'ipd5.6']],
        ['testtask', 'linkCase', testtaskVersions, ['22.1', 'biz13.1', 'max8.1', 'ipd5.1']],
        ['testtask', 'batchAssign', testtaskVersions, ['22.1', 'biz13.1', 'max8.1', 'ipd5.1']],
        ['setting', 'workHours', version23, latestVersions],
        ['my', 'profile', version23, latestVersions],
        ['file', 'read', fileReadVersions, ['22.4', 'biz13.7', 'max8.7', 'ipd5.7']],
        ['file', 'update', newVersions, ['22.4', 'biz13.4', 'max8.4', 'ipd5.4']],
        ['file', 'get', newVersions, ['22.4', 'biz13.4', 'max8.4', 'ipd5.4']],
      ] as const) {
        expect(getModuleAction(module, action)?.minVersion).toEqual(minimums);
        for (const version of minimums) {
          expect(getModuleAction(module, action, { version })).toBeDefined();
          expect(getModuleAction(module, action, { version: `${version}.1` })).toBeDefined();
        }
        for (const version of previous) {
          expect(getModuleAction(module, action, { version })).toBeUndefined();
          setGlobalOptions({ version });
          await expect(request(`${module}/${action}`, { fileID: 1 }, { client })).rejects.toMatchObject({
            code: 'E_UNSUPPORTED_ZENTAO_VERSION', details: { version, minVersion: minimums },
          });
        }
      }
      for (const version of oldVersions) {
        expect(getModuleAction('file', 'create', { version })).toBeDefined();
      }
      expect(transport).not.toHaveBeenCalled();
    } finally { transport.mockRestore(); }
  });

  test('filters all query helpers without consulting globals or modifying registry references', () => {
    setGlobalOptions({ version: '21.0' });
    const original = getModule('story')!;
    const filtered = getModule('STORY', { version: 'biz13.0' })!;
    expect(getModule('story')).toBe(original);
    expect(filtered).not.toBe(original);
    expect(Object.isFrozen(filtered)).toBe(true);
    expect(Object.isFrozen(filtered.actions)).toBe(true);
    expect(filtered.actions.every(action => Object.isFrozen(action))).toBe(true);
    expect(filtered.actions.some(action => action.name === 'getGrades')).toBe(false);
    expect(getModuleAction('story', 'getGrades')).toBeDefined();
    expect(getModuleAction('story', 'getGrades', { version: 'biz13.0' })).toBeUndefined();
    expect(getModuleAction('story', 'ls', { version: '22.0' })?.name).toBe('list');
    expect(getModuleActionParams('doc', 'createMyDoc', { version: '22.0', roles: ['body'] })).toEqual([]);
    expect(getModuleActionParams('doc', 'createMyDoc', { version: '22.5', roles: ['body'] }).length).toBeGreaterThan(0);
    expect(getModuleNames()).toHaveLength(45);
    expect(getModuleNames({ version: '22.0' })).toHaveLength(21);
    expect(getModuleNames({ version: '21.9' })).toEqual([]);
    expect(getModule('doc', { version: '22.0' })).toBeUndefined();
    expect(isModuleName('DOC')).toBe(true);
    expect(isModuleName('DOC', { version: '22.0' })).toBe(false);
  });
});

describe('high-level version checks', () => {
  test('uses globals directly, forces actual config when requested, and checks raw high-level responses', async () => {
    const paths: string[] = [];
    let actualVersion = 'biz13.0';
    const server = Bun.serve({ port: 0, fetch(req) {
      const url = new URL(req.url);
      paths.push(url.pathname + url.search);
      return Response.json(url.searchParams.has('mode') ? { version: actualVersion } : { status: 'success', grades: [] });
    } });
    try {
      const client = new ZentaoClient(server.url.toString());
      setGlobalOptions({ version: 'biz13.5' });
      await request('story/getGrades', {}, { client });
      expect(paths).toEqual(['/api.php/v2/storygrades']);
      paths.length = 0;
      await expect(request('story/getGrades', {}, { client, raw: true, forceRefreshConfig: true,
        skipVersionCheckOnConfigError: true })).rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION',
        details: { action: 'story/getGrades', version: 'biz13.0', minVersion: newVersions } });
      expect(paths).toEqual(['/?mode=getconfig']);
      expect(getGlobalOptions().version).toBe('biz13.5');
      setGlobalOptions({ version: undefined });
      await expect(request('story/getGrades', {}, { client })).rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
      expect(paths).toHaveLength(1);
      actualVersion = 'biz13.5';
      await request('story/getGrades', {}, { client, forceRefreshConfig: true });
      expect(paths).toEqual(['/?mode=getconfig', '/?mode=getconfig', '/api.php/v2/storygrades']);
      setGlobalOptions({ version: 'bad-version' });
      await expect(request('product/list', {}, { client, skipVersionCheckOnConfigError: true }))
        .rejects.toMatchObject({ code: 'E_INVALID_ZENTAO_VERSION' });
      await client.get('/products');
      expect(paths.at(-1)).toBe('/api.php/v2/products');
    } finally { server.stop(true); }
  });

  test('blocks before uploads and autoFill, and enforces omitted editions', async () => {
    const paths: string[] = [];
    const server = Bun.serve({ port: 0, fetch(req) { paths.push(req.url); return Response.json({ status: 'success' }); } });
    try {
      const client = new ZentaoClient(server.url.toString());
      setGlobalOptions({ version: '21.9' });
      await expect(request('file/create', { file: '/does-not-exist', objectType: 'story', objectID: 1 }, { client }))
        .rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
      await expect(request('product/update', { id: 1 }, { client, autoFill: true }))
        .rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
      extendModuleAction('product', 'list', { minVersion: ['22.0'] });
      setGlobalOptions({ version: 'biz99' });
      await expect(request('product/list', {}, { client })).rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
      expect(paths).toEqual([]);
    } finally { server.stop(true); }
  });

  test('fails config discovery by default, optionally skips it, and retries without caching failures', async () => {
    let mode = 'http';
    let configs = 0, calls = 0;
    const server = Bun.serve({ port: 0, fetch(req) {
      if (new URL(req.url).searchParams.has('mode')) {
        configs++;
        if (mode === 'http') return new Response('Unavailable', { status: 503 });
        if (mode === 'html') return new Response('<html>login</html>');
        return Response.json({ version: mode });
      }
      calls++;
      return Response.json({ status: 'success', products: [] });
    } });
    try {
      const client = new ZentaoClient(server.url.toString());
      await expect(request('product/list', {}, { client })).rejects.toMatchObject({ code: 'E_HTTP_ERROR' });
      expect(calls).toBe(0);
      setGlobalOptions({ skipVersionCheckOnConfigError: true });
      await request('product/list', {}, { client });
      expect(calls).toBe(1);
      await expect(request('product/list', {}, { client, skipVersionCheckOnConfigError: false }))
        .rejects.toMatchObject({ code: 'E_HTTP_ERROR' });
      mode = 'html';
      await request('product/list', {}, { client });
      mode = 'biz13.5-beta1';
      await expect(request('product/list', {}, { client })).rejects.toMatchObject({ code: 'E_INVALID_ZENTAO_VERSION' });
      mode = 'biz13.5';
      await request('product/list', {}, { client });
      await request('product/list', {}, { client });
      expect(configs).toBe(6);
      expect(calls).toBe(4);
    } finally { server.stop(true); }
  });

  test.each([false, true])('reuses the resolved version or skip state through autoFill (skip=%p)', async skip => {
    let configs = 0;
    const calls: string[] = [];
    let update: unknown;
    defineModules({ name: 'versioned', actions: [
      { name: 'get', type: 'get', path: '/versioned/{id}', pathParams: { id: 'ID' }, minVersion: newVersions, resultGetter: 'item' },
      { name: 'update', type: 'update', path: '/versioned/{id}', pathParams: { id: 'ID' }, minVersion: newVersions,
        requestBody: { schema: { type: 'object', properties: { name: { type: 'string' }, retained: { type: 'string' } } } } },
    ] });
    const server = Bun.serve({ port: 0, async fetch(req) {
      if (new URL(req.url).searchParams.has('mode')) {
        configs++;
        return skip ? new Response('Unavailable', { status: 503 }) : Response.json({ version: 'biz13.5' });
      }
      calls.push(req.method);
      if (req.method === 'PUT') update = await req.json();
      return Response.json({ status: 'success', item: { name: 'original', retained: 'keep' } });
    } });
    try {
      const client = new ZentaoClient(server.url.toString());
      setGlobalOptions({ version: 'biz13.0' });
      await request('versioned/update', { id: 1, name: 'new' }, { client, autoFill: true,
        forceRefreshConfig: true, skipVersionCheckOnConfigError: skip });
      expect(configs).toBe(1);
      expect(calls).toEqual(['GET', 'PUT']);
      expect(update).toEqual({ name: 'new', retained: 'keep' });
      expect(getGlobalOptions().version).toBe('biz13.0');
    } finally { server.stop(true); }
  });
});
