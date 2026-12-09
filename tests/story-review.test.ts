import { afterEach, expect, test } from 'bun:test';
import { request, setGlobalOptions, ZentaoClient } from '../src/index';

let server: ReturnType<typeof Bun.serve> | undefined;

function setup(handler: (req: Request) => Response | Promise<Response>, version = '22.7') {
  server = Bun.serve({ port: 0, fetch: handler });
  setGlobalOptions({ client: new ZentaoClient(server.url.href), version });
}

afterEach(() => {
  server?.stop(true);
  setGlobalOptions({ client: undefined, version: undefined });
});

test('submits reviewers for an existing story and returns the save message', async () => {
  const calls: unknown[] = [];
  setup(async req => {
    calls.push([req.method, new URL(req.url).pathname, await req.json()]);
    return Response.json({ status: 'success', message: '保存成功', load: '/story-view-7.html' });
  }, '22.0');
  const result = await request('story/submitReview', { storyID: 7, reviewer: ['lisi', 'qa'] });
  expect(result).toMatchObject({ status: 'success', data: '保存成功', writeOutcome: 'confirmed' });
  expect(calls).toEqual([['PUT', '/api.php/v2/stories/7/submitReview', { reviewer: ['lisi', 'qa'] }]]);
});

test('review fills omitted editable fields from one detail request before recording the decision', async () => {
  const calls: unknown[] = [];
  setup(async req => {
    const path = new URL(req.url).pathname;
    if (req.method === 'GET') {
      calls.push([req.method, path]);
      return Response.json({ status: 'success', story: { id: 7, assignedTo: 'lisi', pri: 2, estimate: '1.50', status: 'reviewing' } });
    }
    calls.push([req.method, path, await req.json()]);
    return Response.json({ status: 'success', data: 7 });
  });
  const result = await request('story/review', { storyID: 7, result: 'pass', estimate: 0, comment: '通过' });
  expect(result).toMatchObject({ status: 'success', data: 7, writeOutcome: 'confirmed' });
  expect(calls).toEqual([
    ['GET', '/api.php/v2/stories/7'],
    ['PUT', '/api.php/v2/stories/7/review', {
      result: 'pass', assignedTo: 'lisi', pri: 2, estimate: 0, comment: '通过',
      reviewedDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
    }],
  ]);
});

test('explicit review fields skip the detail request and preserve the rejection reason', async () => {
  const calls: unknown[] = [];
  setup(async req => {
    calls.push([req.method, new URL(req.url).pathname, await req.json()]);
    return Response.json({ status: 'success', data: 7 });
  });
  const body = {
    result: 'reject', closedReason: 'duplicate', duplicateStory: 3, reviewedDate: '2026-12-09 10:00:00',
    assignedTo: '', pri: 2, estimate: 0,
  };
  await request('story/review', { id: 7, pri: 4, data: body });
  expect(calls).toEqual([['PUT', '/api.php/v2/stories/7/review', body]]);
});

test.each([
  { status: 'success', story: { assignedTo: 'lisi', pri: 2 } },
  { status: 'fail', message: 'No access' },
])('failed or incomplete details abort review before writing', async detail => {
  const methods: string[] = [];
  setup(req => { methods.push(req.method); return Response.json(detail); });
  await expect(request('story/review', { id: 7, result: 'clarify' }))
    .rejects.toMatchObject({ code: 'E_API_FAILED', writeOutcome: 'not-sent' });
  expect(methods).toEqual(['GET']);
});

test.each([
  ['story/submitReview', {}, 'reviewer'],
  ['story/submitReview', { reviewer: [] }, 'reviewer'],
  ['story/review', {}, 'result'],
  ['story/review', { result: 'unknown' }, 'result'],
  ['story/review', { result: 'reject' }, 'closedReason'],
  ['story/review', { result: 'reject', closedReason: 'duplicate' }, 'duplicateStory'],
] as const)('rejects invalid %s fields before transport', async (action, fields, param) => {
  let callCount = 0;
  setup(() => { callCount++; return Response.json({ status: 'success' }); });
  await expect(request(action, { id: 7, ...fields })).rejects.toMatchObject({ params: { param } });
  expect(callCount).toBe(0);
});

test('review returns business validation errors and submitReview rejects non-JSON error receipts', async () => {
  setup(req => {
    if (req.url.endsWith('/submitReview')) return new Response('<script>alert("failed")</script>');
    return Response.json({ status: 'fail', message: { comment: ['请填写评审意见'] } });
  });
  const review = await request('story/review', { id: 7, result: 'revert', assignedTo: 'lisi', pri: 2, estimate: 1 });
  expect(review).toMatchObject({ status: 'fail', rawMessage: { comment: ['请填写评审意见'] }, writeOutcome: 'rejected' });
  const submit = await request('story/submitReview', { id: 7, reviewer: ['lisi'] });
  expect(submit).toMatchObject({ status: 'fail', writeOutcome: 'unknown' });
});
