import { afterEach, describe, expect, expectTypeOf, test } from 'bun:test';
import {
  ZentaoClient, getModule, getModuleActionParams, iteratePages, request, setGlobalOptions,
  type BuiltinRequestName, type DataRecord, type RequestResultFor,
} from '../src/index';

let server: ReturnType<typeof Bun.serve>;
const library = { id: 12, name: 'QA', type: 'library', product: 0, deleted: '0' };
const menu = { status: 'success', libraries: { 12: library.name } };
const menuCall = { route: 'GET /caselibs/ajaxGetDropMenu', query: { libID: '0', module: 'caselib', method: 'browse' } };
function mockApi(...responses: unknown[]) {
  const requests: { route: string; query: Record<string, string>; body?: unknown }[] = [];
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const text = await req.text();
      requests.push({
        route: req.method + ' ' + url.pathname.replace('/api.php/v2', ''),
        query: Object.fromEntries(url.searchParams),
        ...(text ? { body: JSON.parse(text) } : {}),
      });
      const next = responses.shift();
      return next instanceof Response ? next : Response.json(next ?? { status: 'success', message: 'saved' });
    },
  });
  setGlobalOptions({ client: new ZentaoClient(server.url.href), version: '22.2' });
  return requests;
}

afterEach(() => {
  server.stop(true);
  setGlobalOptions({ client: undefined, version: undefined });
});

describe('caselib API v2', () => {
  test('supports the 22.2 registry and distinguishes libraries, module options and cases', async () => {
    const calls = mockApi(
      { status: 'success', libraries: { 12: 'QA', 18: 'SDK' } },
      { status: 'success', libID: 12, moduleOptionMenu: { 0: '/', 7: '/Login' } },
      { status: 'success', testcase: { id: 33, lib: 12, product: 0, deleted: 0 } },
    );
    expectTypeOf<'caselib' | 'caselib/12' | 'caselib/import'>().toMatchTypeOf<BuiltinRequestName>();
    expectTypeOf<RequestResultFor<'caselib/browse'>>().toEqualTypeOf<DataRecord[]>();
    expectTypeOf<RequestResultFor<'caselib/get'>>().toEqualTypeOf<DataRecord>();
    expect(getModule('caselib', { version: '22.2' })?.actions).toHaveLength(11);
    expect(getModule('caselib', { version: 'biz12.7.1' })?.actions).toHaveLength(11);
    expect(getModule('caselib', { version: 'biz12.7' })).toBeUndefined();
    expect(getModule('caselib', { version: '21.7' })).toBeUndefined();
    expect(getModuleActionParams('caselib', 'createCase').filter(p => p.required).map(p => p.name)).toEqual(['libID', 'title', 'type']);
    expect((await request('caselib')).data).toEqual([{ id: 12, name: 'QA' }, { id: 18, name: 'SDK' }]);
    expect((await request('caselib/modules', { libID: 12 })).data).toEqual([{ id: 0, name: '/' }, { id: 7, name: '/Login' }]);
    expect(await request('caselib/viewCase', { caseID: 33, version: 2 })).toMatchObject({
      resultObjectType: 'testcase', data: { id: 33, lib: 12 },
    });
    expect(calls).toEqual([
      menuCall,
      { route: 'GET /caselibs/createCase', query: { libID: '12' } },
      { route: 'GET /caselibs/viewCase', query: { caseID: '33', version: '2' } },
    ]);
  });

  test('paginates ID-keyed cases in the requested order and rejects a fallback library', async () => {
    const page = (pageID: number, cases: unknown) => ({
      status: 'success', libID: 12, cases, pager: { recTotal: 3, pageID, recPerPage: 2 },
    });
    const calls = mockApi(page(1, { 9: { id: 9 }, 4: { id: 4 } }), page(2, { 2: { id: 2 } }),
      page(1, []), { ...page(1, []), libID: 99 });
    const ids = [];
    for await (const response of iteratePages('caselib/browse', { libID: 12, browseType: 'byModule', param: 7, recPerPage: 2 })) {
      expect(response.resultObjectType).toBe('testcase');
      ids.push(...response.data.map(row => row.id));
    }
    expect(ids).toEqual([9, 4, 2]);
    expect(calls[1]).toEqual({
      route: 'GET /caselibs/browse', query: { libID: '12', browseType: 'byModule', param: '7', recPerPage: '2', pageID: '2' },
    });
    expect((await request('caselib/browse', { libID: 12 })).data).toEqual([]);
    await expect(request('caselib/browse', { libID: 12 })).rejects.toMatchObject({ code: 'E_API_FAILED' });
  });

  test('uses both path and query IDs and preserves private settings during a partial edit', async () => {
    const lib = { ...library, acl: 'private', desc: 'keep', whitelist: 'a,b' };
    const calls = mockApi({ status: 'success', lib }, { status: 'success', lib }, undefined, menu);
    setGlobalOptions({ version: 'ipd6.1' });
    expect((await request('caselib/12')).data).toEqual(lib);
    await request('caselib/update', { id: 12, data: { name: 'Renamed' } }, { autoFill: true });
    await request('caselib/delete', { libID: 12 });
    const query = { libID: '12' };
    expect(calls).toEqual([
      { route: 'GET /caselibs/12', query }, { route: 'GET /caselibs/12', query },
      { route: 'PUT /caselibs/12', query, body: { name: 'Renamed', acl: 'private', desc: 'keep', whitelist: ['a', 'b'] } },
      menuCall,
      { route: 'DELETE /caselibs/12', query },
    ]);
  });

  test('edits 22.2 libraries without ACL fields and refuses to publish a requested private library', async () => {
    const calls = mockApi({ status: 'success', lib: { ...library, desc: 'keep' } });
    await request('caselib/update', { id: 12, name: 'Renamed' }, { autoFill: true });
    expect(calls[1].body).toEqual({ name: 'Renamed', desc: 'keep' });
    for (const version of ['22.2', '23.0', 'biz14.0', 'max9.0', 'ipd6.0']) {
      setGlobalOptions({ version });
      await expect(request('caselib/create', { name: 'Private', acl: 'private' })).rejects.toMatchObject({
        code: 'E_UNSUPPORTED_ZENTAO_VERSION', writeOutcome: 'not-sent',
      });
    }
    setGlobalOptions({ version: '23.1' });
    await expect(request('caselib/update', { id: 12, name: 'QA' })).rejects.toMatchObject({ code: 'E_MISSING_PARAM' });
    await expect(request('caselib/create', { name: 'QA', acl: 'privte' })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    expect(calls).toHaveLength(2);
  });

  test('rejects missing libraries, deleted libraries, suites, fallback modules and product cases', async () => {
    const deleted = { status: 'success', lib: { ...library, deleted: 1 } };
    const calls = mockApi(
      { status: 'success', load: { alert: 'Missing' } }, deleted, { status: 'success', lib: { ...library, type: 'suite' } },
      { status: 'success', libID: 99, moduleOptionMenu: ['/'] },
      { status: 'success', testcase: { id: 33, lib: 0, product: 1, deleted: 0 } }, deleted, deleted,
    );
    for (let i = 0; i < 3; i++) expect((await request('caselib/12')).status).toBe('fail');
    expect((await request('caselib/modules', { libID: 12 })).status).toBe('fail');
    expect((await request('caselib/viewCase', { caseID: 33 })).status).toBe('fail');
    expect(await request('caselib/12', {}, { raw: true })).toEqual(deleted);
    await expect(request('caselib/update', { libID: 12, name: 'Edit' }, { autoFill: true }))
      .rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
    expect(calls.every(call => call.route.startsWith('GET '))).toBe(true);
  });

  test('does not write to absent libraries or conflicting library IDs', async () => {
    const unavailable = { status: 'success', libraries: { 99: 'Other' } };
    const calls = mockApi(...Array(5).fill(unavailable));
    const row = { title: 'A', type: 'feature' };
    await expect(request('caselib/delete', { id: 99, libID: 12 })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    for (const action of ['delete', 'update', 'createCase', 'batchCreateCase', 'import']) {
      await expect(request('caselib/' + action, { libID: 12, name: 'Edit', ...row, cases: [row] }, { raw: true }))
        .rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
    }
    expect(calls).toEqual(Array(5).fill(menuCall));
  });

  test('recovers only a unique new ID from an empty create response without repeating the POST', async () => {
    const old = { status: 'success', libraries: { 4: 'Old' } };
    const created = { status: 'success', libraries: { 4: 'Old', 7: 'New' } };
    const calls = mockApi(old, new Response(''), created, created, new Response(''),
      old, new Response(''), { status: 'success', libraries: { 7: 'New', 8: 'New' } },
      old, { status: 'fail', message: 'Duplicate' }, old, { status: 'success', id: 9 });
    const create = () => request('caselib/create', { name: 'New' }, { throwOnFail: false });
    expect(await create()).toMatchObject({ status: 'success', data: { id: 7 }, writeOutcome: 'confirmed' });
    expect(await create()).toMatchObject({ status: 'fail', writeOutcome: 'unknown' });
    expect(await create()).toMatchObject({ status: 'fail', writeOutcome: 'unknown' });
    expect(await create()).toMatchObject({ status: 'fail', message: 'Duplicate', writeOutcome: 'rejected' });
    expect(await create()).toMatchObject({ status: 'success', data: { id: 9 }, writeOutcome: 'confirmed' });
    expect(calls.filter(req => req.route === 'POST /caselibs')).toHaveLength(5);
    expect(calls).toHaveLength(12);
  });

  test('pins creation to the selected library, preserves step arrays and propagates validation failures', async () => {
    const calls = mockApi(menu, { result: 'fail', message: { title: 'required' } }, menu, new Response('<html>error</html>'));
    const data = { title: 'Case, one', type: 'feature', steps: ['Open, wait'], expects: ['Ready'], lib: 99 };
    const response = await request('caselib/createCase', { libID: 12, data });
    expect(response).toMatchObject({ status: 'fail', writeOutcome: 'rejected', rawMessage: { title: 'required' } });
    expect(calls[1]).toEqual({ route: 'POST /caselibs/createCase', query: { libID: '12' }, body: { ...data, lib: 12, stepType: ['step'] } });
    expect(data.lib).toBe(99);
    expect(await request('caselib/createCase', { libID: 12, data })).toMatchObject({ status: 'fail', writeOutcome: 'unknown' });
  });

  test('sends a type for every step on 22.2 and preserves explicit grouped steps', async () => {
    const calls = mockApi(menu, undefined, menu);
    const fields = { libID: 12, title: 'Save', type: 'feature', steps: ['Open', 'Save'], expects: ['Ready', 'Done'] };
    await request('caselib/createCase', fields);
    expect(calls[1].body).toMatchObject({ steps: fields.steps, expects: fields.expects, stepType: ['step', 'step'] });
    await request('caselib/createCase', {
      ...fields, steps: ['Group', 'Open', 'Save', 'Close'], expects: ['', 'Ready', 'Done', 'Closed'],
      stepType: ['group', 'item', 'item', 'step'],
    });
    expect(calls[3].body).toMatchObject({
      steps: { '01': 'Group', '01.1': 'Open', '01.2': 'Save', '02': 'Close' },
      expects: { '01': '', '01.1': 'Ready', '01.2': 'Done', '02': 'Closed' },
      stepType: { '01': 'group', '01.1': 'item', '01.2': 'item', '02': 'step' },
    });
    expect(Object.keys((calls[3].body as { steps: object }).steps)).toEqual(['01', '01.1', '01.2', '02']);
    for (const stepType of [[], ['step'], ['step', 'invalid'], ['step', 'item'], ['item', 'step'], ['step', 'group'], ['group', 'item']]) {
      await expect(request('caselib/createCase', { ...fields, stepType })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    }
    expect(calls).toHaveLength(4);
  });

  test('keeps grouped imports in the same order on both import routes', async () => {
    const calls = mockApi(menu, undefined, menu);
    const cases = [{
      title: 'Group', type: 'feature', steps: ['Sign in', 'Verify', 'Close'], expects: ['', 'OK', 'Closed'],
      stepType: ['group', 'item', 'step'],
    }];
    await request('caselib/import', { libID: 12, cases });
    expect(calls[1].body).toMatchObject({
      steps: { '01': 'Sign in', '01.1': 'Verify', '02': 'Close' },
      expects: { '01': '', '01.1': 'OK', '02': 'Closed' },
      stepType: { '01': 'group', '01.1': 'item', '02': 'step' },
    });
    setGlobalOptions({ version: 'ipd6.1' });
    await request('caselib/import', { libID: 12, cases });
    expect(calls[3].body).toMatchObject({
      steps: ['1. Sign in\n1.1. Verify\n2. Close'], expects: ['1. \n1.1. OK\n2. Closed'],
    });
  });

  test('maps structured imports to aligned columns, never overwrites old cases and keeps batch mode separate', async () => {
    const calls = mockApi(menu, undefined, menu);
    setGlobalOptions({ version: 'biz12.7.1' });
    const first = { title: 'A', type: 'feature', pri: 1, module: 4, stage: ['unittest'] };
    const second = { title: 'B', type: 'config', keywords: 'x,y' };
    const columns = {
      title: ['A', 'B'], type: ['feature', 'config'], pri: [1, 3], module: [4, 0], stage: [['unittest'], []],
      keywords: ['', 'x,y'], precondition: ['', ''],
    };
    await request('caselib/batchCreateCase', { libID: 12, cases: [first, second] });
    await request('caselib/import', { libID: 12, data: {
      id: [45], insert: 0, lib: [99], cases: [{ ...first, steps: ['Open', 'Save'], expects: ['Ready', 'Done'] }, second],
    } });
    expect(calls).toEqual([
      menuCall,
      { route: 'POST /caselibs/batchCreateCase', query: { libID: '12' }, body: columns },
      menuCall,
      { route: 'POST /caselibs/showImport', query: { libID: '12' }, body: {
        ...columns, lib: [12, 12], steps: ['1. Open\n2. Save', ''], expects: ['1. Ready\n2. Done', ''], insert: 1, isEndPage: 1,
      } },
    ]);
  });

  test('imports 22.2 cases without a web upload session, validating all rows before the first write', async () => {
    const calls = mockApi(menu);
    const first = { title: 'A', type: 'feature', steps: ['Open', 'Save'], expects: ['Ready', 'Done'] };
    const second = { title: 'B', type: 'config', stage: ['unittest'] };
    await expect(request('caselib/import', { libID: 12, cases: [first, { ...second, steps: [1] }] }))
      .rejects.toMatchObject({ code: 'E_INVALID_PARAM', writeOutcome: 'not-sent' });
    expect(calls).toHaveLength(0);
    const result = await request('caselib/import', { libID: 12, cases: [{ ...first, lib: 99, id: 45, product: 4 }, second] });
    expect(result).toMatchObject({ status: 'success', writeOutcome: 'confirmed' });
    const route = 'POST /caselibs/createCase';
    const query = { libID: '12' };
    const fields = { lib: 12, module: 0, pri: 3, precondition: '', keywords: '' };
    expect(calls).toEqual([
      menuCall,
      { route, query, body: { ...fields, ...first, stage: [], stepType: ['step', 'step'] } },
      { route, query, body: { ...fields, ...second } },
    ]);
  });

  test('stops 22.2 imports on the first unconfirmed row and never retries a partial write', async () => {
    const failure = { result: 'fail', message: 'Invalid module' };
    const calls = mockApi(menu, failure, menu, undefined, failure, menu, undefined, new Response('', { status: 403 }), menu, new Response(''));
    const cases = ['A', 'B', 'C'].map(title => ({ title, type: 'feature' }));
    const run = () => request('caselib/import', { libID: 12, cases }, { throwOnFail: false });
    expect(await run()).toMatchObject({ status: 'fail', writeOutcome: 'rejected', message: 'Invalid module' });
    expect(await run()).toMatchObject({
      status: 'fail', writeOutcome: 'unknown', raw: { confirmed: 1, total: 3, receipt: failure },
    });
    await expect(run()).rejects.toMatchObject({
      code: 'E_HTTP_ERROR', writeOutcome: 'unknown', details: { status: 403, confirmed: 1, total: 3 },
    });
    expect(await run()).toMatchObject({ status: 'fail', writeOutcome: 'unknown', raw: { confirmed: 0, total: 3 } });
    expect(calls.filter(call => call.body).map(call => (call.body as DataRecord).title)).toEqual(['A', 'A', 'B', 'A', 'B', 'A']);
  });

  test('rejects invalid scopes and incomplete batch rows before sending a request', async () => {
    const calls = mockApi();
    const row = { title: 'A', type: 'feature', steps: ['Open'] };
    await expect(request('caselib/browse')).rejects.toMatchObject({ code: 'E_MISSING_PARAM' });
    await expect(request('caselib/delete', { id: 0 })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    await expect(request('caselib/createCase', { ...row, libID: -1 })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    for (const cases of [[], [{}], [{ ...row, expects: [] }], [{ ...row, stage: 'unit' }], [{ ...row, steps: [null] }]]) {
      await expect(request('caselib/import', { libID: 12, cases })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    }
    await expect(request('caselib/batchCreateCase', { libID: 12, cases: [row] })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    expect(calls).toEqual([]);
  });
});
