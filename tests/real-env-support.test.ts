import { describe, expect, mock, test } from 'bun:test';
import {
  createRealEnvTestRun,
  createRealEnvLogger,
  resolveRealEnvRuntimeOptions,
  resolveProductWorkflow,
  resolveRealEnvWorkflowGroup,
  ticketActivationCount,
  testRunQuery,
  transitionEffortIDs,
  createRealEnvCoverage,
  deliverableOption,
  RealEnvBlocked,
  cleanupRealEnvResources,
  projectDocumentCleanup,
  assertTemporaryProjectLibrary,
  type RealEnvResource,
  formatRealEnvError,
  validateRealEnvResponse,
} from './real-env-support';

describe('real environment test support', () => {
  test('keeps HTTP validation details without copying credentials or whole responses', () => {
    const error = Object.assign(new Error('HTTP 400'), { details: {
      body: JSON.stringify({ message: { category: ['required'] }, token: 'secret' }),
    } });
    expect(formatRealEnvError(error)).toBe('HTTP 400: {"category":["required"]}');
    error.details.body = '<html>Server error</html>';
    expect(formatRealEnvError(error)).toBe('HTTP 400');
    expect(formatRealEnvError(null)).toBe('null');
  });

  test('rejects HTML errors and invalid list data even when the SDK reports success', () => {
    const html = '<p>ERROR: the control file module/meeting/control.php not found.</p>';
    expect(() => validateRealEnvResponse({ status: 'success', data: html }, 'list')).toThrow('HTML/error page');
    expect(() => validateRealEnvResponse({ status: 'success', data: {} }, 'list')).toThrow('array');
    expect(() => validateRealEnvResponse({ status: 'fail', message: 'denied', data: {} })).toThrow('denied');
    expect(() => validateRealEnvResponse({ status: 'success', data: { result: 'fail', message: 'denied' } })).toThrow('result=fail');
    expect(() => validateRealEnvResponse({ status: 'success', data: [] }, 'list')).not.toThrow();
    expect(() => validateRealEnvResponse({ status: 'success', data: { content: '<p>Document content</p>' } }, 'object')).not.toThrow();
  });

  test('only deliverable options accept either empty collection and select an ID from the project map', () => {
    for (const data of [{}, []]) {
      expect(() => validateRealEnvResponse({ status: 'success', data }, 'deliverableOptions')).not.toThrow();
      expect(deliverableOption(data)).toBeUndefined();
    }
    expect(() => validateRealEnvResponse({ status: 'success', data: [] }, 'object')).toThrow('an object');
    expect(deliverableOption({ 75: 'Design' })).toBe(75);
    for (const data of [[{ id: 2 }], null, 1, 'wrong', { 0: 'None' }, { 3: 'Test', bad: 'Bad' }, { 5: {} },
      { '3.5': 'Invalid' }, { '9007199254740992': 'Invalid' }]) {
      expect(() => validateRealEnvResponse({ status: 'success', data }, 'deliverableOptions')).toThrow('deliverable');
    }
    expect(() => validateRealEnvResponse({ status: 'success', data: '<p>error</p>' }, 'deliverableOptions')).toThrow('HTML');
    expect(() => validateRealEnvResponse({ status: 'fail', message: 'denied', data: [] }, 'deliverableOptions')).toThrow('denied');
  });

  test('distinguishes blocked scenarios from failed checks and successful calls', async () => {
    const coverage = createRealEnvCoverage(['deliverable/options', 'deliverable/create']);
    coverage.record('deliverable/options', 'success');
    const read = coverage.scenario('read options', async () => {});
    const create = coverage.scenario('create', async () => { throw new RealEnvBlocked('no options'); });
    const verify = coverage.scenario('read back', async () => { throw new Error('wrong ID'); });
    coverage.scenario('requires setup', async () => {});
    await read();
    await expect(create()).rejects.toThrow('no options');
    await expect(verify()).rejects.toThrow('wrong ID');
    expect(coverage.report()).toMatchObject({
      successful: ['deliverable/options'], untested: ['deliverable/create'],
      scenarios: [
        { name: 'read options', outcome: 'success' }, { name: 'create', outcome: 'blocked', reason: 'no options' },
        { name: 'read back', outcome: 'fail', reason: 'wrong ID' },
        { name: 'requires setup', outcome: 'blocked', reason: 'Scenario did not run.' },
      ],
    });
  });

  test('inspects only the exact test task and case in a uniquely identified test run table', () => {
    const tables = [{ name: 'app_task' }, { name: 'app_testrun' }];
    expect(testRunQuery(tables, 123, 456)).toBe(
      'SELECT id, task, `case`, assignedTo FROM `app_testrun` WHERE task = 123 AND `case` = 456',
    );
    for (const options of [[], [{ name: 'other.testrun' }], [...tables, { name: 'other_testrun' }]]) {
      expect(() => testRunQuery(options, 123, 456)).toThrow(RealEnvBlocked);
    }
    expect(() => testRunQuery(tables, 0, 456)).toThrow('positive');
    expect(() => testRunQuery(tables, 123, Number.NaN)).toThrow('positive');
  });

  test('only tracks generated efforts for the specified task and this run’s comment', () => {
    const work = 'run-123 task/finish #17';
    const effort = { id: '32', objectType: 'task', objectID: '17', work };
    expect(transitionEffortIDs([
      effort, { ...effort, id: 33, objectID: 18 }, { ...effort, id: 34, work: 'older run' },
      { ...effort, id: 35, objectType: 'bug' }, { ...effort, id: 0 },
    ], 17, work)).toEqual([32]);
  });

  test('reports every registered action and never hides a failed attempt', () => {
    const coverage = createRealEnvCoverage(['story/list', 'bug/list', 'meeting/list', 'todo/create']);
    coverage.record('story/list', 'success', 'GET /products/{id}/stories');
    coverage.record('story/list', 'success', 'GET /projects/{id}/stories');
    coverage.record('bug/list', 'fail');
    coverage.record('bug/list', 'success');
    const report = coverage.report();
    expect(report.successful).toEqual(['story/list']);
    expect(report.exercised).toBe(2);
    expect(report.failed).toEqual(['bug/list']);
    expect(report.untested).toEqual(['meeting/list', 'todo/create']);
    expect(() => coverage.record('unknown/list', 'success')).toThrow('Unregistered API action');
    expect(report.routes).toHaveLength(2);
    expect(report.calls).toHaveLength(4);
  });

  test('cleanup continues to product deletion after an error and preserves failed resources', async () => {
    const resources = [
      { requestName: 'task/delete' as const, id: 1 },
      { requestName: 'task/delete' as const, id: 1 },
      { requestName: 'project/delete' as const, id: 2 },
      { requestName: 'product/delete' as const, id: 3 },
    ];
    const deleted: number[] = [];
    const result = await cleanupRealEnvResources(resources, async resource => {
      deleted.push(resource.id);
      if (resource.id === 2) throw new Error('permission denied');
    });
    expect(deleted).toEqual([1, 2, 3]);
    expect(result.errors).toEqual(['project/delete #2: permission denied']);
    expect(result.remaining).toEqual([resources[2]]);
  });

  test('cleans both project libraries after dependent fixtures and leaves unrelated libraries alone', () => {
    const resources: RealEnvResource[] = [
      { createdBy: 'doc/createTeamLib', requestName: 'doc/deleteLib', id: 10 },
      { createdBy: 'doc/createProjectLib', requestName: 'doc/deleteLib', id: 11 },
      { createdBy: 'doc/createProjectModule', requestName: 'doc/deleteModule', id: 12 },
      { createdBy: 'doc/createProjectDoc', requestName: 'doc/delete', id: 13 },
      { createdBy: 'doc/createProjectLib', requestName: 'doc/deleteLib', id: 14 },
      { createdBy: 'doc/createProjectDoc', requestName: 'doc/delete', id: 15 },
      { createdBy: 'deliverable/create', requestName: 'deliverable/delete', id: 16 },
      { createdBy: 'nc/createProject', requestName: 'nc/delete', id: 17 },
      { createdBy: 'baseline/create', requestName: 'baseline/delete', id: 18 },
    ];
    expect(projectDocumentCleanup(resources).map(item => item.id)).toEqual([18, 17, 16, 13, 15, 12, 11, 14]);
    // A failure after deleting the references and first document leaves only the outstanding resources.
    const pending = resources.filter(item => ![18, 17, 16, 13].includes(item.id));
    expect(projectDocumentCleanup(pending).map(item => item.id)).toEqual([15, 12, 11, 14]);
  });

  test('requires a matching project, run marker, ID and non-main flag for project library deletion', () => {
    const lib = { id: '11', project: 3, name: 'run project documents library updated', main: '0' };
    expect(() => assertTemporaryProjectLibrary(lib, 11, 3, 'run')).not.toThrow();
    for (const change of [{ id: 12 }, { project: 4 }, { main: 1 }, { main: undefined }, { name: 'old project documents' }]) {
      expect(() => assertTemporaryProjectLibrary({ ...lib, ...change }, 11, 3, 'run')).toThrow('Cannot verify');
    }
  });

  test('reads zero and reactivated ticket counts without treating missing or blank values as zero', () => {
    for (const activatedCount of [0, '0', 3, '3']) {
      expect(ticketActivationCount({ activatedCount })).toBe(Number(activatedCount));
    }
    for (const activatedCount of [undefined, null, '', ' ', false, -1, '1.5', 'invalid', []]) {
      expect(() => ticketActivationCount({ activatedCount })).toThrow('activatedCount');
    }
  });

  test('selects a product workflow from this account only on supported versions', async () => {
    const options = mock(async (_action: string) => [{ id: 0 }, { id: '13' }, { id: 42 }]);
    expect(await resolveProductWorkflow('22.6', options)).toEqual({});
    expect(await resolveProductWorkflow('ipd5.6', options)).toEqual({});
    expect(options).not.toHaveBeenCalled();
    expect(await resolveProductWorkflow('ipd6.1', options)).toEqual({ workflowGroup: 13 });
    expect(options.mock.calls).toEqual([['workflowgroup/productOptions']]);
  });

  test('reports a missing product workflow and propagates option query failures without a retry', async () => {
    await expect(resolveProductWorkflow('23.1', async () => [])).rejects.toThrow('No enabled, non-exclusive product workflow');
    const denied = new Error('Access denied');
    const options = mock(async () => { throw denied; });
    await expect(resolveProductWorkflow('23.1', options)).rejects.toBe(denied);
    expect(options).toHaveBeenCalledTimes(1);
  });

  test('uses a valid Scrum workflow group or an explicit environment override', () => {
    const projects = [
      { model: 'waterfall', workflowGroup: 4 },
      { model: 'scrum', workflowGroup: 0 },
      { model: 'scrum', workflowGroup: 'invalid' },
      { model: 'scrum', workflowGroup: '2' },
    ];

    expect(resolveRealEnvWorkflowGroup(projects)).toBe(2);
    expect(resolveRealEnvWorkflowGroup(projects, '13')).toBe(13);
    expect(resolveRealEnvWorkflowGroup(projects, '0')).toBe(0);
    expect(resolveRealEnvWorkflowGroup([])).toBe(0);
    expect(resolveRealEnvWorkflowGroup([{ model: 'waterfall', workflowGroup: 4 }])).toBe(0);
    for (const value of ['invalid', '-1', '1.5', 'Infinity', '']) {
      expect(() => resolveRealEnvWorkflowGroup(projects, value)).toThrow('ZENTAO_WORKFLOW_GROUP');
    }
  });

  test('parses the keep-test-data CLI flag', () => {
    expect(resolveRealEnvRuntimeOptions(['bun', 'test', '--keep-test-data']).keepTestData).toBe(true);
    expect(resolveRealEnvRuntimeOptions(['bun', 'test']).keepTestData).toBe(false);
  });

  test('builds a bun test run with keep-test-data forwarded through the environment', () => {
    const run = createRealEnvTestRun('/usr/bin/bun', ['bun', 'runner', '--keep-test-data'], {
      EXISTING: '1',
    });

    expect(run.cmd).toEqual(['/usr/bin/bun', 'test', './tests/real-env.ts']);
    expect(run.env).toEqual({
      EXISTING: '1',
      ZENTAO_KEEP_TEST_DATA: '1',
    });
  });

  test('logs environment metadata without secrets', () => {
    const lines: string[] = [];
    const logger = createRealEnvLogger((line) => lines.push(line));

    logger.environment({
      envFiles: ['.env.local', 'env.local'],
      baseUrl: 'https://zentao.example.com',
      authMode: 'token',
      account: 'admin',
      reviewer: 'productManager',
      timeout: 30000,
      insecure: false,
      keepTestData: true,
      token: 'secret-token',
      password: 'secret-password',
    });

    const output = lines.join('\n');
    expect(output).toContain('baseUrl: https://zentao.example.com');
    expect(output).toContain('auth: token');
    expect(output).toContain('keepTestData: true');
    expect(output).not.toContain('secret-token');
    expect(output).not.toContain('secret-password');
  });
});
