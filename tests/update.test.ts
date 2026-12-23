import { afterEach, expect, test } from 'bun:test';
import { request, setGlobalOptions, ZentaoClient } from '../src/index';

let server: ReturnType<typeof Bun.serve> | undefined;

function setup(current: Record<string, unknown>, version = '23.1') {
  const events: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  server = Bun.serve({
    hostname: '127.0.0.1', port: 0,
    async fetch(req) {
      events.push(req.method);
      if (req.method === 'GET') return Response.json({ status: 'success', ...current });
      bodies.push(await req.json() as Record<string, unknown>);
      return Response.json({ status: 'success', id: 7 });
    },
  });
  setGlobalOptions({ client: new ZentaoClient(server.url.toString()), version, autoFill: true });
  return { bodies, events };
}

afterEach(() => {
  server?.stop(true);
  setGlobalOptions({ client: undefined, version: undefined, autoFill: undefined });
});

test('autoFill compares numeric IDs and only fills omitted writable fields', async () => {
  const { events, bodies } = setup({ bug: { id: '7', title: 'old', pri: 2, mailto: 'dev,qa', openedBy: 'owner' } });
  await request('bug/update', { id: 7, bugID: 8, title: 'new' });
  expect(events).toEqual(['GET', 'PUT']);
  expect(bodies).toEqual([{ title: 'new', pri: 2, mailto: ['dev', 'qa'] }]);
});

test.each([0, false, ''])('autoFill accepts a detail with only a falsy field (%p) and no id', async value => {
  const { events } = setup({ bug: { custom: value } });
  await request('bug/update', { id: 7, title: 'new' });
  expect(events).toEqual(['GET', 'PUT']);
});

test('autoFill rejects an empty document even after doc/get adds rawContent', async () => {
  const { events } = setup({ doc: {} });
  await expect(request('doc/update', { docID: 7, title: 'new', content: 'new' })).rejects.toMatchObject({
    code: 'E_API_FAILED', writeOutcome: 'not-sent', message: expect.stringContaining('doc/update'),
  });
  expect(events).toEqual(['GET']);
});

test.each([
  ['testtask', { testtaskID: 7 }], ['testcase', { caseID: 7 }], ['testcase', { testcaseID: 7, caseID: 8 }],
] as const)('autoFill checks the resolved %s path ID (%p)', async (module, params) => {
  const { events } = setup({ [module]: { id: '8', title: 'other', name: 'other' } });
  await expect(request(`${module}/update`, params)).rejects.toMatchObject({
    code: 'E_API_FAILED', writeOutcome: 'not-sent', message: expect.stringContaining('ID 7'),
  });
  expect(events).toEqual(['GET']);
});

test.each(['product', 'execution'])('%s/update never defaults a missing acl to open', async module => {
  const params = { id: 7, name: 'new', begin: '2026-01-01', end: '2026-01-02' };
  const detail: Record<string, unknown> = { id: 7, name: 'old' };
  const { bodies } = setup({ [module]: detail });
  await request(`${module}/update`, params, { autoFill: false });
  await request(`${module}/update`, params);
  detail.acl = 'private';
  await request(`${module}/update`, params);
  await request(`${module}/update`, { ...params, data: { acl: 'open' } });
  expect(bodies[0]).not.toHaveProperty('acl');
  expect(bodies[1]).not.toHaveProperty('acl');
  expect(bodies[2].acl).toBe('private');
  expect(bodies[3].acl).toBe('open');
});

test.each(['22.5', '23.1'])('preserves testcase descriptions, results and types on %s', async version => {
  const { bodies, events } = setup({ testcase: {
    title: 'old', pri: 1, steps: [
      { id: 8, name: '1', desc: 'Click', expect: 'Done', type: 'step' },
      { id: 9, name: '2', step: 'Enter', expect: 'OK', type: 'step' },
    ],
  } }, version);
  await request('testcase/update', { id: 7, title: 'new' });
  expect(events).toEqual(['GET', 'PUT']);
  expect(bodies[0]).toEqual({
    title: 'new', pri: 1, steps: ['Click', 'Enter'], expects: ['Done', 'OK'], stepType: ['step', 'step'],
  });
});

test('keeps child steps between their group and the next top-level step', async () => {
  const { bodies } = setup({ testcase: { title: 'old', steps: [
    { name: '1', desc: 'Group', type: 'group', expect: '' },
    { name: '1.1', desc: 'Child', type: 'item', expect: 'A' },
    { name: '2', desc: 'Last', type: 'step', expect: 'B' },
  ] } });
  await request('testcase/update', { id: 7, title: 'new' });
  const { steps, expects, stepType } = bodies[0] as Record<string, Record<string, string>>;
  expect(Object.keys(steps).map(key => key.split('.').length)).toEqual([1, 2, 1]);
  expect(Object.keys(steps).map(key => [steps[key], expects[key], stepType[key]])).toEqual([
    ['Group', '', 'group'], ['Child', 'A', 'item'], ['Last', 'B', 'step'],
  ]);
});

test('does not mix saved steps with an explicit replacement or clear', async () => {
  const { bodies } = setup({ testcase: {
    title: 'old', steps: [{ desc: 'Old', expect: 'Old result', type: 'step' }], stepType: ['step'],
  } });
  await request('testcase/update', { id: 7, steps: ['new'], expects: ['yes'] });
  await request('testcase/update', { id: 7, data: JSON.stringify({ steps: [] }) });
  expect(bodies).toEqual([{ title: 'old', steps: ['new'], expects: ['yes'] }, { title: 'old', steps: [] }]);
});

test('respects explicit step results and stops on malformed testcase steps', async () => {
  const testcase = { title: 'old', steps: [{ desc: 'One', expect: 'A', type: 'step' }] as unknown[] };
  const { bodies, events } = setup({ testcase });
  await request('testcase/update', { id: 7, data: JSON.stringify({ expects: ['B'] }) });
  expect(bodies[0]).toEqual({ title: 'old', steps: ['One'], expects: ['B'], stepType: ['step'] });
  testcase.steps.push({ id: 8 });
  await expect(request('testcase/update', { id: 7, title: 'new' })).rejects.toMatchObject({ code: 'E_API_FAILED' });
  expect(events).toEqual(['GET', 'PUT', 'GET']);
});

test('does not write the Markdown preview over a collaborative document snapshot', async () => {
  const content = JSON.stringify([
    { flavour: 'affine:paragraph', props: { text: 'Introduction' } },
    { flavour: 'custom:chart', props: { values: [1, 2] } },
  ]);
  const { events, bodies } = setup({ doc: { title: 'Draft', content, contentType: 'doc' } });
  await expect(request('doc/update', { id: 7, title: 'Renamed' })).rejects.toMatchObject({
    code: 'E_MISSING_PARAM', params: { param: 'content' }, writeOutcome: 'not-sent',
  });
  expect(events).toEqual(['GET']);
  await request('doc/update', { id: 7, data: JSON.stringify({ content: '# New body' }) });
  expect(bodies).toEqual([{ title: 'Draft', content: '# New body', contentType: 'doc' }]);
});

test.each([['doc', 'doc'], ['weekly', 'report']])('%s/update keeps the original parent, keywords and draft status', async (module, key) => {
  const detail = { title: 'Draft', parent: 42, keywords: 'a,b', status: 'draft', type: 'text', content: '<p>HTML</p>', contentType: 'html' };
  const { bodies } = setup({ [key]: { ...detail, id: 7, editedBy: 'test', files: [1] } });
  await request(`${module}/update`, { id: 7, title: 'New' });
  await request(`${module}/update`, { id: 7, parent: 0, data: { keywords: '', status: 'normal' } });
  expect(bodies).toEqual([
    { ...detail, title: 'New', parent: module === 'doc' ? '42' : 42 },
    { ...detail, parent: module === 'doc' ? '0' : 0, keywords: '', status: 'normal' },
  ]);
});

test('doc/update sends root, document and module parents as strings', async () => {
  const detail = { title: 'Old', contentType: 'html', content: '<p>Original</p>' };
  const { bodies } = setup({ doc: { ...detail, parent: 0 } });
  await request('doc/update', { id: 7, title: 'New' });
  await request('doc/update', { id: 7, parent: 9, data: JSON.stringify({ parent: 18 }) });
  await request('doc/update', { id: 7, parent: 'm_42' });
  await request('doc/update', { id: 7, ...detail, parent: 0 }, { autoFill: false });
  await request('doc/update', { id: 7, ...detail }, { autoFill: false });
  expect(bodies).toEqual([
    { ...detail, title: 'New', parent: '0' },
    { ...detail, parent: '18' },
    { ...detail, parent: 'm_42' },
    { ...detail, parent: '0' },
    detail,
  ]);
});

test('task/update keeps CC, keywords and effort without moving the task', async () => {
  const { bodies } = setup({ task: {
    id: 7, name: 'Old', mailto: 'qa,pm', assignedTo: 'dev', keywords: 'a,b',
    left: '2.5', consumed: 0, execution: 8, openedBy: 'creator', team: [{ account: 'dev' }],
  } });
  await request('task/update', { id: 7, name: 'Renamed', execution: undefined });
  expect(bodies[0]).toEqual({
    name: 'Renamed', mailto: ['qa', 'pm'], assignedTo: 'dev', keywords: 'a,b', left: 2.5, consumed: 0,
  });
  await request('task/update', { id: 7, mailto: [], data: { left: 0, keywords: '' } });
  expect(bodies[1]).toMatchObject({ mailto: [], left: 0, keywords: '' });
});

test.each(['story', 'epic', 'requirement'])('%s/update retains CC, keywords and source information', async module => {
  const detail = {
    title: 'Old', source: 'customer', sourceNote: 'Original request', keywords: 'iOS,Android',
    feedbackBy: 'Tester', notifyEmail: 'qa@example.test', assignedTo: 'dev',
  };
  const { bodies } = setup({ [module]: { ...detail, mailto: 'qa,pm', reviewedBy: 'admin', openedBy: 'reporter' } });
  await request(`${module}/update`, { id: 7, title: 'New' });
  expect(bodies[0]).toEqual({ ...detail, title: 'New', mailto: ['qa', 'pm'] });
  await request(`${module}/update`, { id: 7, sourceNote: '', data: JSON.stringify({ mailto: [], keywords: '' }) });
  expect(bodies[1]).toMatchObject({ sourceNote: '', mailto: [], keywords: '' });
});

test('ticket/update preserves priority, estimate and CC on older servers', async () => {
  const { bodies } = setup({ ticket: {
    id: 7, title: 'Old', pri: 1, estimate: '1.50', mailto: 'qa,pm', keywords: 'critical',
    deadline: '2026-12-30', assignedTo: 'owner', openedBuild: '1,2', status: 'doing',
  } }, 'biz13.3');
  await request('ticket/update', { id: 7, title: 'New' });
  expect(bodies[0]).toEqual({
    title: 'New', pri: 1, estimate: 1.5, mailto: ['qa', 'pm'], keywords: 'critical',
    deadline: '2026-12-30', assignedTo: 'owner', openedBuild: ['1', '2'],
  });
  await request('ticket/update', { id: 7, pri: 2, data: { pri: 4, estimate: 0, mailto: [] } });
  expect(bodies[1]).toMatchObject({ pri: 4, estimate: 0, mailto: [] });
});

test.each([0, 3])('ticket/update preserves the existing activation count of %i', async activatedCount => {
  const { bodies } = setup({ ticket: {
    title: 'Old', activatedCount, activatedBy: 'dev', activatedDate: '2026-12-22', status: 'active',
  } }, 'ipd6.1');
  await request('ticket/update', { id: 7, title: 'New' });
  await request('ticket/update', { id: 7, data: { activatedCount: 0 } });
  expect(bodies).toEqual([
    { title: 'New', activatedCount },
    { title: 'Old', activatedCount: 0 },
  ]);
});

test('feedback/update preserves notification and visibility settings without reassigning', async () => {
  const fields = { product: 3, public: 0, notify: 1, notifyEmail: 'qa@example.test', pri: 1, keywords: 'login' };
  const { bodies } = setup({ feedback: { ...fields, assignedTo: 'old', mailto: ['qa', 'pm'], title: 'Old' } });
  await request('feedback/update', { id: 7, title: 'New' });
  await request('feedback/update', { id: 7, public: 1, notify: 0, mailto: [], notifyEmail: '' });
  expect(bodies).toEqual([
    { ...fields, mailto: ['qa', 'pm'], title: 'New' },
    { ...fields, title: 'Old', public: 1, notify: 0, mailto: [], notifyEmail: '' },
  ]);
});

test('testtask/update reads the test task before editing on 22.3 and keeps its priority', async () => {
  const detail = { name: 'Release test', build: 5, begin: '2026-01-01', end: '2026-02-01', pri: 1, owner: 'qa' };
  const { events, bodies } = setup({ testtask: { ...detail, type: 'unit,system', mailto: 'qa,pm', id: 7 } }, '22.3');
  await request('testtask/update', { id: 7, name: 'New' });
  await request('testtask/update', { testtaskID: 7, pri: 4, data: { mailto: [] } });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { ...detail, name: 'New', type: ['unit', 'system'], mailto: ['qa', 'pm'] },
    { ...detail, pri: 4, type: ['unit', 'system'], mailto: [] },
  ]);
});

test('release/update reads a release and preserves CC, builds and publication details', async () => {
  const detail = { name: 'R1', system: 3, date: '2026-11-01', releasedDate: '2026-11-02', status: 'normal', marker: 1 };
  const { events, bodies } = setup({ release: { ...detail, build: '5,8', mailto: 'qa,pm', builds: [{ id: 5 }] } }, '22.0');
  await request('release/update', { id: 7, name: 'R2' });
  await request('release/update', { id: 7, mailto: [], build: [9], marker: 0 });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { ...detail, name: 'R2', build: ['5', '8'], mailto: ['qa', 'pm'] },
    { ...detail, marker: 0, build: [9], mailto: [] },
  ]);
});

test('build/update preserves branch and child build IDs from the matching detail', async () => {
  const fields = { execution: 2, product: 3, system: 5, builder: 'dev', date: '2026-10-01', desc: 'Description' };
  const { events, bodies } = setup({ build: { ...fields, name: 'B1', branch: '0,3', builds: '5,6', allBugs: '8,9' } });
  await request('build/update', { id: 7, name: 'B2' });
  await request('build/update', { id: 7, data: { builds: [] }, branch: [0] });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { ...fields, name: 'B2', branch: ['0', '3'], builds: ['5', '6'] },
    { ...fields, name: 'B1', branch: [0], builds: [] },
  ]);
});

test('project/update keeps project settings without inventing product associations', async () => {
  const original = {
    model: 'scrum', workflowGroup: 1, begin: '2026-01-01', end: '2026-02-01',
    parent: 3, PM: 'lead', budget: 35, budgetUnit: 'USD', days: 20, acl: 'private', desc: 'Original',
  };
  const { bodies, events } = setup({ project: { ...original, id: 7, name: 'Old', whitelist: 'qa,pm', status: 'doing' } });
  await request('project/update', { id: 7, name: 'New' });
  await request('project/update', { id: 7, parent: 0, products: [8], whitelist: [], budget: 0 });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { ...original, name: 'New', whitelist: ['qa', 'pm'] },
    { ...original, name: 'Old', parent: 0, products: [8], whitelist: [], budget: 0 },
  ]);
});

test('program/update keeps the parent, budget, currency and access list', async () => {
  const detail = { name: 'P', parent: 8, budget: 125.25, budgetUnit: 'USD', acl: 'private', begin: '2026-01-01', end: '2026-12-31' };
  const { bodies } = setup({ program: { ...detail, whitelist: 'dev,qa', openedBy: 'admin' } });
  await request('program/update', { id: 7, name: 'New' });
  await request('program/update', { id: 7, parent: 0, whitelist: [], budget: 0 });
  expect(bodies).toEqual([
    { ...detail, name: 'New', whitelist: ['dev', 'qa'] },
    { ...detail, parent: 0, whitelist: [], budget: 0 },
  ]);
});

test.each(['product', 'execution'])('%s/update retains a private access list and honors its explicit removal', async module => {
  const detail = { name: 'Old', acl: 'private', whitelist: 'dev,qa', begin: '2026-01-01', end: '2026-01-02' };
  const { bodies } = setup({ [module]: detail });
  await request(`${module}/update`, { id: 7, name: 'New' });
  await request(`${module}/update`, { id: 7, data: { whitelist: [] } });
  expect(bodies[0]).toMatchObject({ acl: 'private', whitelist: ['dev', 'qa'] });
  expect(bodies[1].whitelist).toEqual([]);
});

test('productplan/update preserves multiple branches and accepts the existing branchID option', async () => {
  const { bodies } = setup({ productplan: { id: 7, title: 'Old', branch: '2,3' } });
  await request('productplan/update', { id: 7, title: 'New' });
  await request('productplan/update', { id: 7, data: JSON.stringify({ branchID: 0 }) });
  await request('productplan/update', { id: 7, branch: [4, 5] });
  expect(bodies).toEqual([
    { title: 'New', branch: ['2', '3'] },
    { title: 'Old', branchID: 0, branch: [0] },
    { title: 'Old', branch: [4, 5] },
  ]);
});

test('testcase/update retains stages, linked cases and the original classification', async () => {
  const fields = { branch: 3, scene: 11, color: '#ff0000', keywords: 'search,filter' };
  const { bodies } = setup({ testcase: {
    ...fields, title: 'Old', stage: 'unit,system', linkCase: '17,18', version: 3, lastRunner: 'qa',
  } });
  await request('testcase/update', { id: 7, title: 'New' });
  await request('testcase/update', { id: 7, stage: [], linkCase: [], data: { keywords: '', scene: 0 } });
  expect(bodies).toEqual([
    { ...fields, title: 'New', stage: ['unit', 'system'], linkCase: ['17', '18'] },
    { ...fields, title: 'Old', stage: [], linkCase: [], keywords: '', scene: 0 },
  ]);
});

test.each(['22.5', '22.6', '23.1', 'ipd6.1'])('todo/update formats the date and retains priority, status and the private flag on %s', async version => {
  const detail = { name: 'Old', date: '20261210', type: 'custom', pri: 1, private: 1, status: 'doing' };
  const { bodies } = setup({ todo: { ...detail, id: 7, account: 'dev' } }, version);
  await request('todo/update', { id: 7, name: 'New' });
  await request('todo/update', { id: 7, pri: 3, data: { private: 0, status: 'wait' } });
  expect(bodies).toEqual([
    { ...detail, date: '2026-12-10', name: 'New' },
    { ...detail, date: '2026-12-10', pri: 3, private: 0, status: 'wait' },
  ]);
});

test('todo/update only reformats compact dates from the detail response', async () => {
  const todo = { name: 'Old', date: '2026-12-10', type: 'custom' };
  const { bodies } = setup({ todo });
  await request('todo/update', { id: 7, name: 'New' });
  await request('todo/update', { id: 7, date: '2026-12-11' });
  await request('todo/update', { id: 7, data: { date: '20261212' } });
  expect(bodies).toEqual([
    { ...todo, name: 'New' },
    { ...todo, date: '2026-12-11' },
    { ...todo, date: '20261212' },
  ]);
});

test('meeting/update preserves the calendar date, project and execution when renaming a meeting', async () => {
  const fields = { project: 8, execution: 12, mode: 'online', host: 'qa', participant: ['qa', 'pm'] };
  const meeting = { ...fields, name: 'Old', date: '2026-12-01', begin: '09:30:00', end: '10:00:00' };
  const { bodies } = setup({ meeting });
  await request('meeting/update', { id: 7, name: 'New' });
  await request('meeting/update', { id: 7, project: 0, execution: 0, data: { begin: '2026-12-02 08:00', end: '2026-12-02 09:00' } });
  meeting.begin = '2026-12-01 09:30:00';
  await request('meeting/update', { id: 7, name: 'New' });
  expect(bodies[0]).toEqual({ ...fields, name: 'New', begin: '2026-12-01 09:30:00', end: '2026-12-01 10:00:00' });
  expect(bodies[1]).toEqual({ ...fields, name: 'Old', project: 0, execution: 0, begin: '2026-12-02 08:00', end: '2026-12-02 09:00' });
  expect(bodies[2]).toEqual(bodies[0]);
});

test.each(['risk', 'opportunity'])('%s/update preserves dates, resolution and recipients without copying calculated values', async module => {
  const fields = {
    name: 'Old', identifiedDate: '2026-01-02', plannedClosedDate: '2026-03-04', actualClosedDate: '2026-03-01',
    resolution: 'Handled',
  };
  const { bodies } = setup({ [module]: { ...fields, mailto: 'qa,pm', ratio: 9, editedBy: 'admin' } });
  await request(`${module}/update`, { id: 7, name: 'New' });
  await request(`${module}/update`, { id: 7, actualClosedDate: '', data: { mailto: [] } });
  expect(bodies).toEqual([
    { ...fields, name: 'New', mailto: ['qa', 'pm'] },
    { ...fields, actualClosedDate: '', mailto: [] },
  ]);
});

test('change/update keeps the selected deliverables and review deadline from projectchange', async () => {
  const original = { name: 'Old', urgency: 'urgent', type: 'dev', owner: 'dev', reason: 'Scope', desc: 'Details' };
  const { bodies } = setup({ projectchange: { ...original, deliverable: '11,22', deadline: '2026-12-31', reviewID: 9 } });
  await request('change/update', { id: 7, name: 'New' });
  await request('change/update', { id: 7, deliverable: [], data: { deadline: '' } });
  expect(bodies).toEqual([
    { ...original, name: 'New', deliverable: ['11', '22'], deadline: '2026-12-31' },
    { ...original, deliverable: [], deadline: '' },
  ]);
});

test('nc/update preserves an existing deliverable and accepts a replacement', async () => {
  const { bodies } = setup({ nc: { title: 'Old', severity: 2, deliverable: 11, objectID: 99 } });
  await request('nc/update', { id: 7, title: 'New' });
  await request('nc/update', { id: 7, data: { deliverable: 16 } });
  expect(bodies).toEqual([
    { title: 'New', severity: 2, deliverable: 11 },
    { title: 'Old', severity: 2, deliverable: 16 },
  ]);
});

test('nc/update preserves the assignment time only while the assignee stays the same', async () => {
  const nc = { title: 'Old', severity: 2, assignedTo: 'qa', assignedDate: '2026-11-08 11:35:42' };
  const { bodies } = setup({ nc }, 'ipd6.1');
  await request('nc/update', { id: 7, title: 'New' });
  await request('nc/update', { id: 7, severity: 1, assignedTo: 'qa' });
  await request('nc/update', { id: 7, assignedTo: 'dev' });
  await request('nc/update', { id: 7, assignedTo: 'qa', data: JSON.stringify({ assignedTo: '' }) });
  await request('nc/update', { id: 7, assignedTo: 'dev', data: { assignedDate: '2026-12-10 10:00:00' } });
  expect(bodies).toEqual([
    { ...nc, title: 'New' },
    { ...nc, severity: 1 },
    { title: 'Old', severity: 2, assignedTo: 'dev' },
    { title: 'Old', severity: 2, assignedTo: '' },
    { ...nc, assignedTo: 'dev', assignedDate: '2026-12-10 10:00:00' },
  ]);
});

test('nc/update skips a blank assignment time and respects an explicit date', async () => {
  const nc = { title: 'Old', severity: 2, assignedTo: '' };
  const { bodies } = setup({ nc: { ...nc, assignedDate: '' } });
  await request('nc/update', { id: 7, title: 'New' });
  await request('nc/update', { id: 7, assignedTo: 'qa', assignedDate: '2026-12-10 10:00:00' });
  expect(bodies).toEqual([
    { ...nc, title: 'New' },
    { ...nc, assignedTo: 'qa', assignedDate: '2026-12-10 10:00:00' },
  ]);
});

test('baseline/update keeps the end date and category while accepting an explicit date change', async () => {
  const { bodies } = setup({ baseline: { title: 'Old', version: 'V1', category: '1,2', end: '2026-12-31', reviewID: 9 } });
  await request('baseline/update', { id: 7, title: 'New' });
  await request('baseline/update', { id: 7, end: '2027-01-01' });
  expect(bodies).toEqual([
    { title: 'New', version: 'V1', category: ['1', '2'], end: '2026-12-31' },
    { title: 'Old', version: 'V1', category: ['1', '2'], end: '2027-01-01' },
  ]);
});

test('workflow/updateField preserves the stored default, length, rules and value flag', async () => {
  const detail = { name: 'Old', control: 'input', length: '100', default: '12,34', rules: '1,3', isValue: 1 };
  const { bodies } = setup({ field: { ...detail, field: 'unchangedCode', role: 'custom', options: [] } });
  await request('workflow/updateField', { fieldID: 7, name: 'New' });
  await request('workflow/updateField', { fieldID: 7, rules: '', data: { default: '', isValue: 0 } });
  expect(bodies).toEqual([
    { ...detail, name: 'New' },
    { ...detail, default: '', rules: '', isValue: 0 },
  ]);
});

test('workflow/updateLabel preserves data filters, both range limits and sort order on rename', async () => {
  const { bodies } = setup({ label: {
    type: 'data', label: 'Old', params: [
      { field: 'deleted', operator: 'equal', value: '0' },
      { field: 'amount', operator: 'between', value: '10', value2: '25' },
    ], orderBy: [{ field: 'amount', type: 'desc' }, { field: 'id', type: 'asc' }],
  } });
  await request('workflow/updateLabel', { labelID: 7, label: 'New' });
  await request('workflow/updateLabel', { labelID: 7, data: {
    fields: ['name'], operators: ['equal'], values: ['New'], orderFields: [], orderTypes: [],
  } });
  expect(bodies).toEqual([
    {
      type: 'data', label: 'New', fields: ['deleted', 'amount'], operators: ['equal', 'between'],
      values: ['0', '10'], values2: ['', '25'], orderFields: ['amount', 'id'], orderTypes: ['desc', 'asc'],
    },
    { type: 'data', label: 'Old', fields: ['name'], operators: ['equal'], values: ['New'], orderFields: [], orderTypes: [] },
  ]);
});

test('workflow/updateLabel retains a SQL condition without adding data filters', async () => {
  const { bodies } = setup({ label: { type: 'sql', label: 'Old', params: [], sql: 'amount > 5', orderBy: [] } });
  await request('workflow/updateLabel', { labelID: 7, label: 'New' });
  await request('workflow/updateLabel', { labelID: 7, sql: 'amount > 10' });
  expect(bodies).toEqual([
    { type: 'sql', label: 'New', sql: 'amount > 5' },
    { type: 'sql', label: 'Old', sql: 'amount > 10' },
  ]);
});

test('workflow/updateLabel stops before writing incomplete filter or order rows', async () => {
  const label = { type: 'data', label: 'Old', params: [{ field: 'id' }] as unknown[], orderBy: [] as unknown[] };
  const { events } = setup({ label });
  const rename = () => request('workflow/updateLabel', { labelID: 7, label: 'New' });
  await expect(rename()).rejects.toMatchObject({ code: 'E_API_FAILED' });
  label.params = [{ field: 'id', operator: 'equal', value: '7' }];
  label.orderBy = [null];
  await expect(rename()).rejects.toMatchObject({ code: 'E_API_FAILED' });
  expect(events).toEqual(['GET', 'GET']);
});

test.each(['22.4', '23.1'])('system/update preserves description and child applications on %s', async version => {
  const { events, bodies } = setup({ system: { name: 'Old', children: '3,4', desc: 'Details', integrated: 1 } }, version);
  await request('system/update', { id: 7, name: 'New' });
  await request('system/update', { id: 7, children: [], data: { desc: '' } });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { name: 'New', children: ['3', '4'], desc: 'Details' },
    { name: 'Old', children: [], desc: '' },
  ]);
});

test('system/update still accepts a complete request on servers without system/get', async () => {
  const { events, bodies } = setup({}, '22.3');
  await request('system/update', { id: 7, name: 'New', children: [], desc: 'Details' });
  await expect(request('system/update', { id: 7, name: 'New' })).rejects.toMatchObject({ code: 'E_MISSING_PARAM' });
  expect(events).toEqual(['PUT']);
  expect(bodies).toEqual([{ name: 'New', children: [], desc: 'Details' }]);
});

test('project/update keeps enabled story types, authorization and task date policy', async () => {
  const fields = {
    name: 'Old', model: 'scrum', workflowGroup: 1, begin: '2026-01-01', end: '2026-11-30',
    code: 'APP', taskDateLimit: 'limit',
  };
  const { bodies } = setup({ project: { ...fields, storyType: 'story,requirement', auth: 'extend,reset' } });
  await request('project/update', { id: 7, name: 'New' });
  await request('project/update', { id: 7, storyType: ['story'], data: { auth: [], taskDateLimit: 'auto' } });
  expect(bodies).toEqual([
    { ...fields, name: 'New', storyType: ['story', 'requirement'], auth: ['extend', 'reset'] },
    { ...fields, storyType: ['story'], auth: [], taskDateLimit: 'auto' },
  ]);
});

test('product/update keeps permission groups, planning owners, code and status', async () => {
  const original = { name: 'Old', code: 'APP', status: 'closed', acl: 'custom' };
  const { bodies } = setup({ product: { ...original, groups: '2,5', PMT: 'pm,dev', createdBy: 'admin' } }, 'ipd6.1');
  await request('product/update', { id: 7, name: 'New' });
  await request('product/update', { id: 7, groups: [], PMT: ['pm'], data: { code: '' } });
  expect(bodies).toEqual([
    { ...original, name: 'New', groups: ['2', '5'], PMT: ['pm', 'dev'] },
    { ...original, code: '', groups: [], PMT: ['pm'] },
  ]);
});

test('execution/update keeps the original team, stage settings, status and description', async () => {
  const original = {
    name: 'Old', code: 'DEV', begin: '2026-01-01', end: '2026-01-31', team: 'Engineering',
    status: 'doing', desc: '<p>Original</p>', attribute: 'dev', percent: 25.5,
  };
  const { bodies } = setup({ execution: { ...original, percent: '25.50', progress: 10, teamCount: 4 } });
  await request('execution/update', { id: 7, name: 'New' });
  await request('execution/update', { id: 7, percent: 0, data: { desc: '', team: 'QA' } });
  expect(bodies).toEqual([
    { ...original, name: 'New' },
    { ...original, percent: 0, desc: '', team: 'QA' },
  ]);
});

test('testcase/update aligns explicit results and types with the original grouped step keys', async () => {
  const { bodies } = setup({ testcase: { title: 'Old', steps: [
    { name: '1', desc: 'Group', type: 'group' },
    { name: '1.1', desc: 'Child', type: 'item', expect: 'A' },
    { name: '2', desc: 'Last', type: 'step', expect: 'B' },
  ] } });
  await request('testcase/update', { id: 7, expects: ['', 'Updated', 'B'] });
  await request('testcase/update', { id: 7, data: JSON.stringify({
    expects: { '1.1': 'Updated', 2: 'B' }, stepType: { 1: 'group', '1.1': 'step', 2: 'step' },
  }) });
  for (const body of bodies) {
    const { steps, expects, stepType } = body as Record<string, Record<string, string>>;
    const keys = Object.keys(steps);
    expect(keys.map(key => expects[key] ?? '')).toEqual(['', 'Updated', 'B']);
    expect(keys.map(key => stepType[key])).toEqual(['group', body === bodies[0] ? 'item' : 'step', 'step']);
  }
});

test.each(['story', 'epic', 'requirement'])('%s/update keeps all reviewers when only the title changes', async module => {
  const { events, bodies } = setup({ [module]: {
    title: 'Old', status: 'reviewing', reviewer: ['qa', 'pm'], pendingReviewer: 'pm', notReview: ['pm'], reviewedBy: 'qa',
  } });
  await request(`${module}/update`, { id: 7, title: 'New' });
  await request(`${module}/update`, { id: 7, reviewer: ['dev'] });
  await request(`${module}/update`, { id: 7, reviewer: ['dev'], data: JSON.stringify({ reviewer: [] }) });
  expect(events).toEqual(['GET', 'PUT', 'GET', 'PUT', 'GET', 'PUT']);
  expect(bodies).toEqual([
    { title: 'New', reviewer: ['qa', 'pm'] },
    { title: 'Old', reviewer: ['dev'] },
    { title: 'Old', reviewer: [] },
  ]);
});
