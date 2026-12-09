import { afterEach, beforeEach, expect, test } from 'bun:test';
import { ZentaoClient, request, setGlobalOptions } from '../src/index';
import { resetModuleDefinitions } from '../src/modules/registry';

beforeEach(() => {
  resetModuleDefinitions();
  setGlobalOptions({ version: '22.2' });
});
afterEach(() => setGlobalOptions({ version: undefined }));

test('links versioned cases and assigns them within the same testtask', async () => {
  const received: { path: string; method: string; body: unknown }[] = [];
  const receipt = { status: 'success', message: '保存成功', load: true };
  const server = Bun.serve({ port: 0, async fetch(req) {
    const url = new URL(req.url);
    received.push({ path: url.pathname + url.search, method: req.method, body: await req.json() });
    return Response.json(receipt);
  } });
  try {
    const client = new ZentaoClient(server.url.href);
    await expect(request('testtask/linkCase', { testtaskID: 17, case: [42, 53], version: [2, 1] }, { client }))
      .resolves.toMatchObject({ status: 'success', data: '保存成功', writeOutcome: 'confirmed' });
    await expect(request('testtask/batchAssign', { id: 17, data: { caseIdList: [53], assignedTo: 'lisi' } }, { client }))
      .resolves.toMatchObject({ status: 'success', data: '保存成功', writeOutcome: 'confirmed' });
    expect(received).toEqual([
      { path: '/api.php/v2/testtasks/17/linkCase', method: 'POST', body: { case: [42, 53], version: [2, 1] } },
      { path: '/api.php/v2/testtasks/17/batchAssign', method: 'POST', body: { caseIdList: [53], assignedTo: 'lisi' } },
    ]);
  } finally { server.stop(true); }
});

test('incomplete or invalid testtask batches never reach transport', async () => {
  let received = 0;
  const server = Bun.serve({ port: 0, fetch() { received++; return Response.json({ status: 'success' }); } });
  try {
    const client = new ZentaoClient(server.url.href);
    const examples: [string, Record<string, unknown>, string, string][] = [
      ['linkCase', { case: [42] }, 'E_MISSING_PARAM', 'version'],
      ['linkCase', { case: [42, 53], version: [2] }, 'E_INVALID_PARAM', 'version'],
      ['linkCase', { case: [], version: [] }, 'E_INVALID_PARAM', 'case'],
      ['linkCase', { case: [42], version: [0] }, 'E_INVALID_PARAM', 'version'],
      ['batchAssign', { caseIdList: [42] }, 'E_MISSING_PARAM', 'assignedTo'],
      ['batchAssign', { caseIdList: [], assignedTo: 'lisi' }, 'E_INVALID_PARAM', 'caseIdList'],
      ['batchAssign', { caseIdList: [42], assignedTo: '' }, 'E_INVALID_PARAM', 'assignedTo'],
    ];
    for (const [name, params, code, param] of examples) {
      await expect(request(`testtask/${name}`, { id: 17, ...params }, { client }))
        .rejects.toMatchObject({ code, params: { param } });
    }
    expect(received).toBe(0);
  } finally { server.stop(true); }
});

test('a structured linkCase error under status success preserves evidence of a partial write', async () => {
  const params = { id: 17, case: [42, 53], version: [2, 1] };
  const message = { case: ['无法关联用例'] };
  const receipt = { status: 'success', message };
  const server = Bun.serve({ port: 0, fetch: () => Response.json(receipt) });
  try {
    const client = new ZentaoClient(server.url.href);
    await expect(request('testtask/linkCase', params, { client, throwOnFail: true }))
      .rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'unknown', details: { rawMessage: message } });
    const outcomes: string[] = [];
    expect(await request('testtask/linkCase', params, { client, raw: true, onWriteOutcome(outcome) { outcomes.push(outcome); } }))
      .toEqual(receipt);
    expect(outcomes).toEqual(['unknown']);
  } finally { server.stop(true); }
});

test('batchAssign preserves server validation errors', async () => {
  const message = { assignedTo: ['用户不存在'] };
  const receipt = { status: 'fail', message };
  const server = Bun.serve({ port: 0, fetch: () => Response.json(receipt) });
  try {
    const client = new ZentaoClient(server.url.href);
    await expect(request('testtask/batchAssign', { id: 17, caseIdList: [42], assignedTo: 'unknown' }, { client }))
      .resolves.toMatchObject({ status: 'fail', rawMessage: message, raw: receipt, writeOutcome: 'rejected' });
  } finally { server.stop(true); }
});
