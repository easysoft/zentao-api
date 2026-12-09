import { afterEach, expect, test } from 'bun:test';
import { ZentaoClient, request, setGlobalOptions } from '../src/index';

afterEach(() => setGlobalOptions({ version: undefined }));

test.each([
  ['a flat execution ID', { execution: '34' }, { execution: 34 }],
  ['the overriding execution ID from data', { execution: 34, data: { execution: 35 } }, { execution: 35 }],
  ['a name change without an execution ID', { name: 'Rename task' }, { name: 'Rename task' }],
] as const)('task/update sends %s to the task endpoint', async (_label, params, expectedBody) => {
  const received: Array<{ method: string; path: string; body: unknown }> = [];
  const server = Bun.serve({ port: 0, async fetch(req) {
    const url = new URL(req.url);
    received.push({ method: req.method, path: url.pathname + url.search, body: await req.json() });
    return Response.json({ status: 'success', data: 42 });
  } });
  try {
    setGlobalOptions({ version: '23.0' });
    const client = new ZentaoClient(server.url.href);
    const response = await request('task/update', { taskID: 42, ...params }, { client });
    expect(response.status).toBe('success');
    expect(received).toEqual([{ method: 'PUT', path: '/api.php/v2/tasks/42', body: expectedBody }]);
  } finally {
    server.stop(true);
  }
});
