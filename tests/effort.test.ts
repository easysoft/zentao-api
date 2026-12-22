import { afterEach, describe, expect, expectTypeOf, test } from 'bun:test';
import {
  ZentaoClient, getModule, getModuleActionParams, request, setGlobalOptions,
  type BuiltinRequestName, type DataRecord, type RequestResultFor,
} from '../src/index';

const fields = { date: '2026-11-02', work: 'Check results', consumed: 1.25, left: 2.75 };
const effort = {
  ...fields, id: 47, objectType: 'task', objectID: 12, account: 'dev', deleted: '0', consumed: '1.25', left: '2.75',
};
const task = { id: 12, deleted: 0, left: '8.00' };
const detail = { status: 'success', task, effort };
const saved = { status: 'success', message: 'saved' };
let server: ReturnType<typeof Bun.serve>;

function mockEfforts(...responses: unknown[]) {
  const calls: { route: string; query: Record<string, string>; referer: string | null; body?: unknown }[] = [];
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const body = await req.text();
      calls.push({
        route: req.method + ' ' + url.pathname, query: Object.fromEntries(url.searchParams),
        referer: req.headers.get('referer'), body: body ? JSON.parse(body) : undefined,
      });
      const response = responses.shift();
      return response instanceof Response ? response : Response.json(response ?? saved);
    },
  });
  setGlobalOptions({ client: new ZentaoClient(server.url.href + 'zentao'), version: 'ipd6.1' });
  return calls;
}

afterEach(() => {
  server.stop(true);
  setGlobalOptions({ client: undefined, version: undefined, autoFill: undefined });
});

describe('task effort API v2', () => {
  test('forwards left on task start and finish only when explicitly provided', async () => {
    const calls = mockEfforts();
    setGlobalOptions({ version: 'biz12.7.1' });
    const realStarted = '2026-11-02 09:00:00';
    const params = { id: 12, realStarted, finishedDate: '2026-11-02 10:00:00', currentConsumed: 1 };
    await request('task/start', { id: 12, realStarted, consumed: 1, left: 6 });
    await request('task/finish', { ...params, left: 4.5 });
    await request('task/finish', { ...params, left: 4, data: { left: 0 } });
    await request('task/finish', params);
    expect(calls[0].body).toMatchObject({ left: 6 });
    expect(calls[1].route).toBe('PUT /zentao/api.php/v2/tasks/12/finish');
    expect(calls[1].body).toMatchObject({ left: 4.5, currentConsumed: 1 });
    expect(calls[2].body).toMatchObject({ left: 0 });
    expect(calls[3].body).not.toHaveProperty('left');
    expect(getModuleActionParams('task', 'finish').find(field => field.name === 'left'))
      .toMatchObject({ role: 'body', type: 'number', required: false });
  });

  test('exposes the CRUD and batch actions on supported editions only', async () => {
    const calls = mockEfforts();
    expectTypeOf<'effort' | 'effort/47' | 'effort/create' | 'effort/batchCreate' | 'effort/update' | 'effort/delete'>()
      .toMatchTypeOf<BuiltinRequestName>();
    expectTypeOf<RequestResultFor<'effort/list'>>().toEqualTypeOf<DataRecord[]>();
    expectTypeOf<RequestResultFor<'effort/47'>>().toEqualTypeOf<DataRecord>();
    for (const version of ['22.0', 'biz12.7.1', 'biz13.0', 'max8.0', 'ipd5.0']) {
      expect(getModule('effort', { version })?.actions).toHaveLength(6);
    }
    expect(getModuleActionParams('effort', 'create').map(field => field.name))
      .toEqual(['taskID', 'date', 'work', 'consumed', 'left']);
    setGlobalOptions({ version: 'biz12.7' });
    await expect(request('effort/list', { taskID: 12 })).rejects.toMatchObject({ code: 'E_UNSUPPORTED_ZENTAO_VERSION' });
    expect(calls).toHaveLength(0);
  });

  test('uses Biz 12.7.1 log deletion only for a verified task effort and never retries a failed write', async () => {
    const calls = mockEfforts(detail, saved, detail, new Response('', { status: 500 }),
      { ...detail, effort: { ...effort, objectType: 'bug' } }, detail, saved);
    setGlobalOptions({ version: 'biz12.7.1' });
    expect(await request('effort/delete', { id: 47 })).toMatchObject({ status: 'success', writeOutcome: 'confirmed' });
    await expect(request('effort/delete', { id: 47 })).rejects.toMatchObject({ code: 'E_HTTP_ERROR', writeOutcome: 'unknown' });
    await expect(request('effort/delete', { id: 47 })).rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
    setGlobalOptions({ version: 'biz13.0' });
    await request('effort/delete', { id: 47 });
    const read = { route: 'GET /zentao/api.php/v2/tasks/47/editEffort', query: { effortID: '47' } };
    const legacy = { route: 'DELETE /zentao/api.php/v2/efforts/47', query: { effortID: '47', confirm: 'yes', from: 'list' } };
    expect(calls).toMatchObject([read, legacy, read, legacy, read, read,
      { route: 'DELETE /zentao/api.php/v2/tasks/47/deleteWorkhour', query: { effortID: '47', confirm: 'yes' } },
    ]);
  });

  test('requests scoped workhours with a site referer and converts ID maps to ordered lists', async () => {
    const newer = { ...effort, id: 53, date: '2026-11-03' };
    const raw = { status: 'success', task, efforts: { 53: newer, 47: effort } };
    const calls = mockEfforts(raw, raw, raw, { ...raw, efforts: [] }, { ...raw, task: { id: 19 } });
    expect(await request('effort', { taskID: 12 })).toMatchObject({ data: [newer, effort], resultObjectType: 'effort' });
    expect((await request('effort/list', { taskID: 12, orderBy: 'date_asc' }, { pick: ['id'] })).data)
      .toEqual([{ id: 47 }, { id: 53 }]);
    expect(await request('effort/list', { taskID: 12 }, { raw: true })).toEqual(raw);
    expect((await request('effort/list', { taskID: 12 })).data).toEqual([]);
    await expect(request('effort/list', { taskID: 12 })).rejects.toMatchObject({ code: 'E_API_FAILED' });
    expect(calls[1]).toMatchObject({
      route: 'GET /zentao/api.php/v2/tasks/12/recordWorkhour', query: { taskID: '12', orderBy: 'date_asc' },
      referer: server.url.href + 'zentao/',
    });
  });

  test.each([{ objectID: 13 }, { objectType: 'bug' }, { deleted: 1 }])(
    'rejects a list containing an unrelated or deleted effort: %p', async patch => {
      mockEfforts({ status: 'success', task, efforts: [effort, { ...effort, id: 53, ...patch }] });
      await expect(request('effort/list', { taskID: 12 })).rejects.toMatchObject({ code: 'E_API_FAILED' });
    },
  );

  test('submits aligned hour columns for single and batch entries, including explicit zero left', async () => {
    const calls = mockEfforts();
    const last = { ...fields, date: '2026-11-03', work: 'Finish', consumed: 2.75, left: 0 };
    expect(await request('effort/create', { taskID: 12, ...fields, data: { left: 0 } })).toMatchObject({
      status: 'success', writeOutcome: 'confirmed', data: 'saved',
    });
    expect(await request('effort/batchCreate', { taskID: 12, efforts: [fields, last] })).toMatchObject({ status: 'success' });
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.route).toBe('POST /zentao/api.php/v2/tasks/12/recordWorkhour');
      expect(call.query).toEqual({ taskID: '12' });
    }
    expect(calls[0].body).toEqual({ date: [fields.date], work: [fields.work], consumed: [1.25], left: [0] });
    expect(calls[1].body).toEqual({
      date: [fields.date, last.date], work: [fields.work, last.work], consumed: [1.25, 2.75], left: [2.75, 0],
    });
  });

  test.each([{ work: 'Correct' }, { date: '2026-11-01' }, { consumed: 2 }, { left: 0 }])(
    'fills omitted values from the effort, never from task totals: %p', async patch => {
      const calls = mockEfforts(detail, saved);
      const result = await request('effort/update', { id: 47, data: patch }, { autoFill: true });
      expect(result.writeOutcome).toBe('confirmed');
      expect(calls.map(c => c.route)).toEqual([
        'GET /zentao/api.php/v2/tasks/47/editEffort', 'PUT /zentao/api.php/v2/tasks/47/editEffort',
      ]);
      for (const c of calls) expect(c.query).toEqual({ effortID: '47' });
      expect(calls[1].body).toEqual({ ...fields, ...patch });
    },
  );

  test('checks an active task record before full edits and deletes, even in raw mode', async () => {
    const calls = mockEfforts(detail, detail, saved, detail, saved);
    expect((await request('effort/47')).data).toEqual(effort);
    await request('effort/update', { effortID: 47, ...fields });
    expect(await request('effort/delete', { effortID: 47 }, { raw: true })).toEqual(saved);
    expect(calls.map(c => c.route.split(' ')[0])).toEqual(['GET', 'GET', 'PUT', 'GET', 'DELETE']);
    expect(calls[4]).toMatchObject({
      route: 'DELETE /zentao/api.php/v2/tasks/47/deleteWorkhour', query: { effortID: '47', confirm: 'yes' },
    });
    expect(calls[4].body).toBeUndefined();
  });

  test.each([
    { ...detail, effort: { ...effort, deleted: 1 } },
    { ...detail, effort: { ...effort, objectType: 'bug' } },
    { ...detail, effort: { ...effort, objectID: 13 } },
    { ...detail, effort: { ...effort, id: 48 } },
    { ...detail, task: { ...task, deleted: 1 } },
    { status: 'fail', message: 'forbidden' },
    { status: 'success', task },
  ])('never modifies deleted, mismatched or unreadable records: %#', async invalid => {
    const calls = mockEfforts(invalid, invalid, invalid);
    await expect(request('effort/delete', { id: 47 })).rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
    await expect(request('effort/update', { id: 47, ...fields })).rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
    await expect(request('effort/update', { id: 47, left: 0 }, { autoFill: true })).rejects.toMatchObject({
      code: 'E_API_FAILED', writeOutcome: 'not-sent',
    });
    expect(calls.map(c => c.route.split(' ')[0])).toEqual(['GET', 'GET', 'GET']);
  });

  test('rejects invalid hours, rows and conflicting targets without network requests', async () => {
    const calls = mockEfforts();
    for (const patch of [{ left: -1 }, { left: '' }, { left: false }, { left: [] }, { consumed: 0 }, { consumed: NaN }, { date: 'bad' }]) {
      await expect(request('effort/create', { taskID: 12, ...fields, ...patch })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    }
    await expect(request('effort/list')).rejects.toMatchObject({ code: 'E_MISSING_PARAM' });
    await expect(request('effort/create', { taskID: 12, ...fields, left: undefined })).rejects.toMatchObject({ code: 'E_MISSING_PARAM' });
    await expect(request('effort/update', { id: 47, ...fields, data: { left: ' ' } })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    await expect(request('effort/delete', { id: 1, effortID: 47 })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    await expect(request('effort/delete', { id: -1 })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    for (const efforts of [[], [fields, null], [fields, { ...fields, left: -1 }], [fields, { ...fields, work: [] }]]) {
      await expect(request('effort/batchCreate', { taskID: 12, efforts })).rejects.toMatchObject({ code: 'E_INVALID_PARAM' });
    }
    expect(calls).toHaveLength(0);
  });

  test('preserves server validation rejections and treats invalid receipts as unknown', async () => {
    mockEfforts({ result: 'fail', message: { date: 'future date' } }, new Response('<html>PHP error</html>'));
    const input = { taskID: 12, ...fields };
    expect(await request('effort/create', input)).toMatchObject({ status: 'fail', writeOutcome: 'rejected', rawMessage: { date: 'future date' } });
    expect(await request('effort/create', input)).toMatchObject({ status: 'fail', writeOutcome: 'unknown' });
  });
});
